from typing import Optional

from pydantic import BaseModel, Field


class DocumentProcessingResponse(BaseModel):
    document_name: str
    document_id: Optional[str] = None
    content_hash: Optional[str] = None
    source_id: Optional[str] = None

    total_pages: int = Field(..., ge=0)
    extracted_pages: int = Field(..., ge=0)

    total_chunks: int = Field(..., ge=0)
    previously_stored: int = Field(..., ge=0)
    newly_stored: int = Field(..., ge=0)
    removed_stale_chunks: int = Field(default=0, ge=0)

    total_stored: int = Field(..., ge=0)

    status: str