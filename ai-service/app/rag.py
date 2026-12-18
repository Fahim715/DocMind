import json
import time
from typing import Iterator

from . import prompts, vector_store
from .config import get_settings
from .embeddings import embed_query
from .guardrails import check_question, flags_for
from .llm import complete, stream
from .reranker import rerank
from .schemas import ChatRequest, HistoryMessage

IDK = prompts.IDK


def sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


# ---------- 1. follow-up questions ----------
def rewrite_question(question: str, history: list[HistoryMessage]) -> str:
    if not history:
        return question
    convo = "\n".join(f"{m.role}: {m.content[:1000]}" for m in history[-6:])
    text, _ = complete(
        prompts.REWRITE_SYSTEM,
        [{"role": "user", "content": f"Conversation:\n{convo}\n\nFollow-up question: {question}"}],
        max_tokens=200,
    )
    return text.strip() or question


# ---------- 2 + 3. retrieve and rerank ----------
def retrieve(query: str, workspace_ids: list[int], document_ids: list[int] | None = None) -> list[dict]:
    s = get_settings()
    hits = vector_store.search(embed_query(query), workspace_ids, s.top_k_retrieve, document_ids)
    if not hits:
        return []
    for hit, score in zip(hits, rerank(query, [h["text"] for h in hits])):
        hit["rerank_score"] = score
    hits.sort(key=lambda h: h["rerank_score"], reverse=True)
    return [h for h in hits[: s.top_k_final] if h["rerank_score"] >= s.min_rerank_score]


def public_sources(sources: list[dict]) -> list[dict]:
    return [
        {"n": i, "document_id": s["document_id"], "title": s["title"], "page": s["page"],
         "text": s["text"], "score": round(s["rerank_score"], 3)}
        for i, s in enumerate(sources, start=1)
    ]


def history_messages(history: list[HistoryMessage]) -> list[dict]:
    """Chat models expect user/assistant turns that alternate and start with 'user'."""
    msgs: list[dict] = []
    for m in history[-10:]:
        if not msgs and m.role == "assistant":
            continue
        if msgs and msgs[-1]["role"] == m.role:
            msgs[-1]["content"] += "\n\n" + m.content
        else:
            msgs.append({"role": m.role, "content": m.content})
    if msgs and msgs[-1]["role"] == "user":
        msgs.pop()                          # the new question must follow an assistant turn
    return msgs


def _prepare(req: ChatRequest):
    standalone = rewrite_question(req.question, req.history)
    sources = retrieve(standalone, req.workspace_ids, req.document_ids)
    messages = history_messages(req.history) + [
        {"role": "user", "content": prompts.qa_user_message(req.question, sources)}
    ]
    return standalone, sources, messages


# ---------- 4 + 5. answer (streaming, for chat) ----------
def answer_stream(req: ChatRequest) -> Iterator[str]:
    started = time.perf_counter()
    elapsed = lambda: int((time.perf_counter() - started) * 1000)

    error = check_question(req.question)
    if error:
        yield sse({"type": "error", "message": error})
        return
    try:
        standalone, sources, messages = _prepare(req)
        yield sse({"type": "sources", "sources": public_sources(sources), "rewritten_question": standalone})

        if not sources:
            yield sse({"type": "token", "text": IDK})
            yield sse({"type": "done", "answered": False, "latency_ms": elapsed(),
                       "usage": {"input_tokens": 0, "output_tokens": 0, "cost_usd": 0},
                       "flags": flags_for(req.question), "prompt_version": prompts.PROMPT_VERSION})
            return

        usage: dict = {}
        for kind, value in stream(prompts.qa_system(req.style), messages):
            if kind == "token":
                yield sse({"type": "token", "text": value})
            else:
                usage = value
        yield sse({"type": "done", "answered": True, "latency_ms": elapsed(), "usage": usage,
                   "flags": flags_for(req.question), "prompt_version": prompts.PROMPT_VERSION})
    except Exception as exc:                      # never leave the browser hanging
        yield sse({"type": "error", "message": f"The AI service failed: {exc.__class__.__name__}"})
        raise


# ---------- the same, without streaming (used by the evaluation script) ----------
def answer_once(req: ChatRequest) -> dict:
    standalone, sources, messages = _prepare(req)
    if not sources:
        return {"answer": IDK, "sources": [], "usage": {}}
    text, usage = complete(prompts.qa_system(req.style), messages)
    return {"answer": text, "sources": public_sources(sources), "usage": usage, "rewritten": standalone}


# ---------- AI tools: summary, compare, FAQ ----------
def document_text(document_id: int) -> tuple[str, str]:
    chunks = vector_store.get_document_chunks(document_id)
    if not chunks:
        raise LookupError(f"Document {document_id} is not indexed")
    lines, page = [], None
    for c in chunks:
        if c["page"] != page:
            page = c["page"]
            lines.append(f"\n[Page {page}]")
        lines.append(c["text"])
    # note: chunks overlap a little, so some sentences appear twice; the model copes fine
    return chunks[0]["title"], "\n".join(lines)


def _add(total: dict, usage: dict) -> dict:
    return {k: total.get(k, 0) + usage.get(k, 0) for k in ("input_tokens", "output_tokens", "cost_usd")}


def document_notes(document_id: int) -> tuple[str, str, dict]:
    """Small local models have small context windows (a few thousand tokens), so a long
    document cannot be sent in one piece. "Map-reduce": take notes on each part (map),
    then work from the combined notes (reduce)."""
    s = get_settings()
    title, text = document_text(document_id)
    size = s.tool_part_chars
    parts = [text[i:i + size] for i in range(0, len(text), size)][: s.tool_max_parts]
    if len(parts) == 1:
        return title, parts[0], {}
    notes, usage = [], {}
    for n, part in enumerate(parts, start=1):
        note, u = complete(prompts.MAP_SYSTEM, [{"role": "user", "content": part}], max_tokens=600)
        notes.append(f"(Part {n})\n{note}")
        usage = _add(usage, u)
    return title, "\n\n".join(notes), usage


def summarize(document_id: int, style: str) -> dict:
    title, notes, usage = document_notes(document_id)
    system = prompts.SUMMARY_SYSTEM.format(style=prompts.STYLE_RULES[style])
    summary, u = complete(system, [{"role": "user", "content": f"<document title=\"{title}\">\n{notes}\n</document>"}])
    return {"title": title, "summary": summary, "usage": _add(usage, u)}


def compare(document_id_a: int, document_id_b: int) -> dict:
    title_a, notes_a, u1 = document_notes(document_id_a)
    title_b, notes_b, u2 = document_notes(document_id_b)
    content = (f"<document_a title=\"{title_a}\">\n{notes_a}\n</document_a>\n\n"
               f"<document_b title=\"{title_b}\">\n{notes_b}\n</document_b>")
    result, u3 = complete(prompts.COMPARE_SYSTEM, [{"role": "user", "content": content}], max_tokens=2000)
    return {"title_a": title_a, "title_b": title_b, "comparison": result, "usage": _add(_add(u1, u2), u3)}


def _parse_json(raw: str) -> dict:
    """Small models sometimes wrap JSON in ```json fences or add a sentence; recover the object."""
    start, end = raw.find("{"), raw.rfind("}")
    if start == -1 or end == -1:
        return {}
    try:
        return json.loads(raw[start:end + 1])
    except json.JSONDecodeError:
        return {}


def faq(document_id: int, count: int) -> dict:
    title, notes, usage = document_notes(document_id)
    content = f"Write {count} FAQs.\n\n<document title=\"{title}\">\n{notes}\n</document>"
    raw, u = complete(prompts.FAQ_SYSTEM, [{"role": "user", "content": content}], max_tokens=2000, json_mode=True)
    faqs = [f for f in _parse_json(raw).get("faqs", []) if isinstance(f, dict) and f.get("question")]
    for f in faqs:
        f.setdefault("answer", "")
        f.setdefault("page", 0)
    return {"title": title, "faqs": faqs, "usage": _add(usage, u)}