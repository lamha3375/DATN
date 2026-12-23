
from typing import List, Optional

from pydantic import BaseModel, Field


class SearchRequest(BaseModel):
    """Thông tin đầu vào cho Vector Search."""

    query: str = Field(
        ...,
        min_length=1,
        description="Nội dung cần tìm kiếm."
    )

    top_k: int = Field(
        default=5,
        ge=1,
        le=20,
        description="Số lượng chunks tối đa cần truy xuất."
    )


class SearchResultItem(BaseModel):
    """Một đoạn văn bản được truy xuất từ ChromaDB."""

    chunk_id: str = Field(
        description="ID duy nhất của chunk."
    )

    document_id: Optional[str] = None

    document_name: Optional[str] = None

    source_id: Optional[str] = None

    source_ids: List[str] = Field(
        default_factory=list
    )

    content_hash: Optional[str] = None

    token_count: Optional[int] = None

    page_number: Optional[int] = None

    chunk_index: Optional[int] = None

    content: str

    distance: float = Field(
        description="Khoảng cách cosine trả về từ ChromaDB."
    )


class SearchResponse(BaseModel):
    """Kết quả Vector Search."""

    query: str

    total_results: int

    results: List[SearchResultItem] = Field(
        default_factory=list
    )
