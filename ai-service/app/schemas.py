from typing import Literal

from pydantic import BaseModel, Field

Style = Literal["concise", "detailed", "simple"]


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    workspace_ids: list[int] = Field(min_length=1)       # Laravel decides which ones are allowed
    document_ids: list[int] | None = None                # optional: ask about specific documents
    history: list[HistoryMessage] = []
    style: Style = "concise"


class SummarizeRequest(BaseModel):
    document_id: int
    style: Style = "concise"


class CompareRequest(BaseModel):
    document_id_a: int
    document_id_b: int


class FaqRequest(BaseModel):
    document_id: int
    count: int = Field(default=8, ge=3, le=20)