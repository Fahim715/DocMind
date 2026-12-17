from functools import lru_cache

import torch
from sentence_transformers import SentenceTransformer

from .config import get_settings

# BGE models expect this instruction in front of search *queries* (not passages).
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


def pick_device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    if torch.backends.mps.is_available():
        return "mps"
    return "cpu"


@lru_cache
def get_embedder() -> SentenceTransformer:
    return SentenceTransformer(get_settings().embedding_model, device=pick_device())


def embedding_dim() -> int:
    return get_embedder().get_sentence_embedding_dimension()


def embed_passages(texts: list[str]) -> list[list[float]]:
    vectors = get_embedder().encode(
        texts, batch_size=32, normalize_embeddings=True, show_progress_bar=False
    )
    return vectors.tolist()


def embed_query(text: str) -> list[float]:
    return get_embedder().encode(QUERY_PREFIX + text, normalize_embeddings=True).tolist()