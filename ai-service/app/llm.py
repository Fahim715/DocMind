from functools import lru_cache
from typing import Iterator

from openai import OpenAI

from .config import get_settings


def base_url() -> str:
    s = get_settings()
    if s.llm_base_url:
        return s.llm_base_url
    return {
        "ollama": f"{s.ollama_url.rstrip('/')}/v1",
        "groq": "https://api.groq.com/openai/v1",
        "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/",
    }[s.llm_provider]


@lru_cache
def get_client() -> OpenAI:
    s = get_settings()
    # Ollama ignores the key, but the library requires some value.
    return OpenAI(base_url=base_url(), api_key=s.llm_api_key or "not-needed", timeout=600, max_retries=2)


def usage_dict(usage) -> dict:
    if usage is None:                                   # some servers do not report usage
        return {"input_tokens": 0, "output_tokens": 0, "cost_usd": 0}
    s = get_settings()
    inp, out = usage.prompt_tokens or 0, usage.completion_tokens or 0
    cost = inp / 1_000_000 * s.price_input_per_mtok + out / 1_000_000 * s.price_output_per_mtok
    return {"input_tokens": inp, "output_tokens": out, "cost_usd": round(cost, 6)}


def _with_system(system: str, messages: list[dict]) -> list[dict]:
    return [{"role": "system", "content": system}] + messages


def complete(system: str, messages: list[dict], max_tokens: int = 1500,
             json_mode: bool = False) -> tuple[str, dict]:
    s = get_settings()
    kwargs = dict(model=s.llm_model, messages=_with_system(system, messages),
                  max_tokens=max_tokens, temperature=s.llm_temperature)
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}   # ask for valid JSON only
    response = get_client().chat.completions.create(**kwargs)
    return response.choices[0].message.content or "", usage_dict(response.usage)


def stream(system: str, messages: list[dict], max_tokens: int = 1500) -> Iterator[tuple[str, object]]:
    """Yields ("token", "some text") many times, then ("done", usage_dict) once."""
    s = get_settings()
    chunks = get_client().chat.completions.create(
        model=s.llm_model, messages=_with_system(system, messages),
        max_tokens=max_tokens, temperature=s.llm_temperature,
        stream=True, stream_options={"include_usage": True},   # last chunk carries token counts
    )
    usage, finish = None, None
    for chunk in chunks:
        if chunk.usage:
            usage = chunk.usage
        if chunk.choices:
            choice = chunk.choices[0]
            if choice.delta and choice.delta.content:
                yield "token", choice.delta.content
            if choice.finish_reason:
                finish = choice.finish_reason
    yield "done", {**usage_dict(usage), "stop_reason": finish}