import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from . import rag, vector_store
from .chunking import chunk_pages
from .config import get_settings
from .embeddings import embed_passages, get_embedder
from .parsing import extract_pages
from .reranker import rerank
from .schemas import ChatRequest, CompareRequest, FaqRequest, SummarizeRequest
from .security import require_internal_key

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("docmind")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load both PyTorch models and make sure the collection exists before taking traffic.
    get_embedder()
    rerank("warm up", ["warm up"])
    vector_store.ensure_collection()
    log.info("DocMind AI service ready")
    yield


app = FastAPI(title="DocMind AI Service", version="1.0.0", lifespan=lifespan)
protected = [Depends(require_internal_key)]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/ingest", dependencies=protected)
def ingest(
    file: UploadFile = File(...),
    document_id: int = Form(...),
    workspace_id: int = Form(...),
    title: str = Form(...),
):
    data = file.file.read()
    try:
        pages = extract_pages(file.filename or title, data)
    except ValueError as exc:
        raise HTTPException(status_code=415, detail=str(exc))
    s = get_settings()
    chunks = chunk_pages(pages, s.chunk_size, s.chunk_overlap)
    if not chunks:
        raise HTTPException(status_code=422, detail="No text found. Scanned PDFs need OCR first.")
    vectors = embed_passages([c["text"] for c in chunks])
    vector_store.delete_document(document_id)          # makes re-indexing safe
    vector_store.upsert_chunks(document_id, workspace_id, title, chunks, vectors)
    log.info("ingested document %s: %s pages, %s chunks", document_id, len(pages), len(chunks))
    return {"document_id": document_id, "pages": len(pages), "chunks": len(chunks)}


@app.delete("/documents/{document_id}", dependencies=protected)
def delete_document(document_id: int):
    vector_store.delete_document(document_id)
    return {"deleted": document_id}


@app.post("/chat", dependencies=protected)
def chat(req: ChatRequest):
    return StreamingResponse(
        rag.answer_stream(req),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


def _not_indexed(exc: LookupError):
    raise HTTPException(status_code=404, detail=str(exc))


@app.post("/summarize", dependencies=protected)
def summarize(req: SummarizeRequest):
    try:
        return rag.summarize(req.document_id, req.style)
    except LookupError as exc:
        _not_indexed(exc)


@app.post("/compare", dependencies=protected)
def compare(req: CompareRequest):
    try:
        return rag.compare(req.document_id_a, req.document_id_b)
    except LookupError as exc:
        _not_indexed(exc)


@app.post("/faq", dependencies=protected)
def faq(req: FaqRequest):
    try:
        return rag.faq(req.document_id, req.count)
    except LookupError as exc:
        _not_indexed(exc)