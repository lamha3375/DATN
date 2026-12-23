
from typing import List, Optional, Union

from pydantic import BaseModel, Field


class AnswerSource(BaseModel):
    """Thông tin nguồn tài liệu được truy xuất."""

    document_name: str = Field(
        description="Tên tài liệu hoặc PDF chứa nội dung tham khảo."
    )

    page_number: Optional[Union[int, str]] = Field(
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

    title: Optional[str] = Field(
        default=None,
        description="Nhan đề nguồn trong danh mục tài liệu."
    )

    author: Optional[str] = Field(
        default=None,
        description="Tác giả nguồn tài liệu."
    )

    year: Optional[Union[str, int]] = Field(
        default=None,
        description="Năm xuất bản hoặc niên đại nguồn."
    )

    link: Optional[str] = Field(
        default=None,
        description="Liên kết tham khảo của nguồn nếu có."
    )

    document_names: List[str] = Field(
        default_factory=list,
        description="Tên các tệp PDF liên kết với nguồn."
    )

    pages: List[Union[int, str]] = Field(
        default_factory=list,
        description="Các trang đã được truy xuất từ nguồn."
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
