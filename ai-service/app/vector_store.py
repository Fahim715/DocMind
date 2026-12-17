import uuid
from functools import lru_cache

from qdrant_client import QdrantClient, models

from .config import get_settings
from .embeddings import embedding_dim


@lru_cache
def get_client() -> QdrantClient:
    s = get_settings()
    return QdrantClient(url=s.qdrant_url, api_key=s.qdrant_api_key, timeout=60)


def ensure_collection() -> None:
    s, client = get_settings(), get_client()
    if client.collection_exists(s.collection_name):
        return
    client.create_collection(
        s.collection_name,
        vectors_config=models.VectorParams(size=embedding_dim(), distance=models.Distance.COSINE),
    )
    for field in ("workspace_id", "document_id"):
        client.create_payload_index(
            s.collection_name, field_name=field, field_schema=models.PayloadSchemaType.INTEGER
        )


def _doc_filter(document_id: int) -> models.Filter:
    return models.Filter(must=[
        models.FieldCondition(key="document_id", match=models.MatchValue(value=document_id))
    ])


def upsert_chunks(document_id: int, workspace_id: int, title: str,
                  chunks: list[dict], vectors: list[list[float]]) -> None:
    s, client = get_settings(), get_client()
    points = [
        models.PointStruct(
            id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"docmind/{document_id}/{c['chunk_index']}")),
            vector=vector,
            payload={
                "document_id": document_id,
                "workspace_id": workspace_id,
                "title": title,
                "page": c["page"],
                "chunk_index": c["chunk_index"],
                "text": c["text"],
            },
        )
        for c, vector in zip(chunks, vectors)
    ]
    for i in range(0, len(points), 256):                 # send in batches
        client.upsert(s.collection_name, points=points[i:i + 256], wait=True)


def delete_document(document_id: int) -> None:
    s = get_settings()
    get_client().delete(s.collection_name, points_selector=models.FilterSelector(filter=_doc_filter(document_id)))


def search(vector: list[float], workspace_ids: list[int], limit: int,
           document_ids: list[int] | None = None) -> list[dict]:
    s = get_settings()
    must = [models.FieldCondition(key="workspace_id", match=models.MatchAny(any=workspace_ids))]
    if document_ids:
        must.append(models.FieldCondition(key="document_id", match=models.MatchAny(any=document_ids)))
    result = get_client().query_points(
        s.collection_name, query=vector, query_filter=models.Filter(must=must),
        limit=limit, with_payload=True,
    )
    return [{"id": str(p.id), "score": p.score, **p.payload} for p in result.points]


def get_document_chunks(document_id: int) -> list[dict]:
    """All chunks of one document, in order (used by summarise / compare / FAQ)."""
    s, client = get_settings(), get_client()
    payloads, offset = [], None
    while True:
        batch, offset = client.scroll(
            s.collection_name, scroll_filter=_doc_filter(document_id),
            limit=256, offset=offset, with_payload=True, with_vectors=False,
        )
        payloads.extend(p.payload for p in batch)
        if offset is None:
            break
    return sorted(payloads, key=lambda p: p["chunk_index"])