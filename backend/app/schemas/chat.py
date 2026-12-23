
from typing import Any, Dict, List

from pydantic import BaseModel, Field, field_validator

from app.schemas.answer import AnswerSource


class ChatRequest(BaseModel):
    """Request cho chức năng hỏi đáp lịch sử sử dụng RAG và GraphRAG."""

    query: str = Field(
        ...,
        min_length=1,
        max_length=1000,
        description="Câu hỏi lịch sử của người dùng."
    )

    vector_top_k: int = Field(
        default=5,
        ge=1,
        le=10,
        description="Số lượng đoạn văn bản tối đa truy xuất từ ChromaDB."
    )

    graph_top_k: int = Field(
        default=5,
        ge=1,
        le=10,
        description="Số lượng thực thể hoặc kết quả tối đa truy xuất từ Neo4j."
    )

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Câu hỏi không được để trống.")

        return value


class ChatResponse(BaseModel):
    """Response trả về từ hệ thống hỏi đáp RAG + GraphRAG."""

    query: str

    answer: str

    sources: List[AnswerSource] = Field(
        default_factory=list,
        description="Danh sách nguồn tài liệu được sử dụng để tạo câu trả lời."
    )

    has_sufficient_context: bool = Field(
        default=False,
        description="Cho biết ngữ cảnh truy xuất có đủ để trả lời hay không."
    )

    is_history_related: bool = Field(
        default=True,
        description="Cho biết câu hỏi có liên quan đến lịch sử hay không."
    )

    metadata: Dict[str, Any] = Field(
        default_factory=dict,
        description="Thông tin bổ sung về quá trình truy xuất và sinh câu trả lời."
    )
