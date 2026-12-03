# Schema request/response Chat
from typing import List, Dict, Any

from pydantic import BaseModel, Field, field_validator

from app.schemas.answer import AnswerSource


class ChatRequest(BaseModel):
    """Request cho chức năng hỏi đáp lịch sử sử dụng RAG và GraphRAG."""

    query: str = Field(
        ...,
        min_length=1,
        max_length=1000,
        description="Câu hỏi của người dùng"
    )

    vector_top_k: int = Field(default=5, ge=1, le=10)
    graph_top_k: int = Field(default=5, ge=1, le=10)

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Câu hỏi không được để trống.")
        return value


class ChatResponse(BaseModel):
    """Response trả về từ hệ thống hỏi đáp."""

    query: str
    answer: str
    sources: List[AnswerSource] = Field(default_factory=list)
    has_sufficient_context: bool = False
    is_history_related: bool = True
    metadata: Dict[str, Any] = Field(default_factory=dict)
