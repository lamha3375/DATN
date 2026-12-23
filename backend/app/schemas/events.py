
from typing import Any, Optional

from pydantic import BaseModel, Field


class EventResponse(BaseModel):
    """Thông tin chi tiết một sự kiện lịch sử."""

    event_id: str

    event_name: Optional[str] = None

    start_date: Optional[str] = None
    end_date: Optional[str] = None

    event_type: Optional[str] = None
    sub_event_type: Optional[str] = None
    period_group: Optional[str] = None

    time_precision: Optional[str] = None

    description: Optional[str] = None
    significance: Optional[str] = None
    result: Optional[str] = None

    people: Any = None
    location: Any = None
    now_location: Optional[str] = None

    rag_text: Optional[str] = None

    source_id: Optional[str] = None

    verification_status: Optional[str] = None
    scope_status: Optional[str] = None
