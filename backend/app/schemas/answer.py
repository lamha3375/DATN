
from typing import List, Optional, Union

from pydantic import BaseModel, Field


class AnswerSource(BaseModel):
    """Thông tin nguồn tài liệu được truy xuất."""

    document_name: str = Field(
        description="Tên tài liệu hoặc PDF chứa nội dung tham khảo."
    )

    page_number: Optional[int] = Field(
        default=None,
        description="Số trang chứa nội dung tham khảo."
    )

    chunk_id: Optional[Union[str, int]] = Field(
        default=None,
        description="Định danh đoạn văn bản được truy xuất."
    )

    source_id: Optional[str] = Field(
        default=None,
        description="Mã nguồn tài liệu trong Neo4j."
    )


class GeneratedAnswer(BaseModel):
    """Cấu trúc câu trả lời Gemini phải sinh ra."""

    answer: str = Field(
        description="Nội dung trả lời câu hỏi bằng tiếng Việt."
    )

    has_sufficient_context: bool = Field(
        description="Ngữ cảnh có đủ căn cứ để trả lời hay không."
    )

    is_history_related: bool = Field(
        description=(
            "Câu hỏi có liên quan đến phạm vi lịch sử "
            "của trợ lý hay không."
        )
    )


class AnswerResponse(BaseModel):
    """Cấu trúc kết quả trả về từ AnswerGenerationService."""

    query: str

    answer: str

    sources: List[AnswerSource] = Field(
        default_factory=list
    )

    has_sufficient_context: bool = False

    is_history_related: bool = True
