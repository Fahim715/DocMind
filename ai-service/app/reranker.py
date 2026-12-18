from functools import lru_cache

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

from .config import get_settings
from .embeddings import pick_device


@lru_cache
def _load():
    name = get_settings().reranker_model
    tokenizer = AutoTokenizer.from_pretrained(name)
    model = AutoModelForSequenceClassification.from_pretrained(name)
    device = pick_device()
    model.to(device).eval()
    return tokenizer, model, device


def rerank(query: str, passages: list[str]) -> list[float]:
    """Return one relevance score between 0 and 1 for each passage."""
    if not passages:
        return []
    tokenizer, model, device = _load()
    batch = tokenizer(
        [query] * len(passages), passages,          # pairs: (question, passage)
        padding=True, truncation=True, max_length=512, return_tensors="pt",
    ).to(device)
    with torch.inference_mode():
        logits = model(**batch).logits.squeeze(-1)  # shape [number of passages]
        scores = torch.sigmoid(logits)
    return scores.cpu().tolist()