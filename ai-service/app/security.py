import secrets

from fastapi import Header, HTTPException

from .config import get_settings


def require_internal_key(x_internal_key: str = Header(default="")) -> None:
    # compare_digest avoids leaking the key through timing differences
    if not secrets.compare_digest(x_internal_key, get_settings().internal_api_key):
        raise HTTPException(status_code=401, detail="Invalid internal key")