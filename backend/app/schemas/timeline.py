
from typing import Any, List, Optional

from pydantic import BaseModel, Field


class TimelineEvent(BaseModel):
    """Thông tin sự kiện lịch sử trên dòng thời gian."""

    event_id: Optional[str] = None

    event_name: str

    start_date: Optional[str] = None

    end_date: Optional[str] = None

    event_type: Optional[str] = None

    sub_event_type: Optional[str] = None

    period_group: Optional[str] = None

    time_precision: Optional[str] = None

    location: Any = None

    now_location: Optional[str] = None

    people: Any = None

    description: Optional[str] = None

    result: Optional[str] = None

    significance: Optional[str] = None

    rag_text: Optional[str] = None

    source_id: Optional[str] = None

    verification_status: Optional[str] = None

    scope_status: Optional[str] = None


class TimelineResponse(BaseModel):
    total: int
    start_date: str
    end_date: str
    events: List[TimelineEvent] = Field(
        default_factory=list
    )
