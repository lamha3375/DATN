from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.services.personal_journal_service import (
    JOURNAL_PROFILES,
    PersonalJournalService,
)

router = APIRouter(
    prefix="/api/journal",
    tags=["Personal Historical Journal"],
)


class PersonalJournalRequest(BaseModel):
    profile_id: Literal["scholar", "craftsman", "merchant", "farmer", "religious"]
    year: int = Field(..., ge=1771, le=1802)


@router.get("/profiles")
def get_journal_profiles():
    return {
        "data": [
            {
                "profile_id": profile_id,
                "label": profile["label"],
                "from_year": profile["from_year"],
                "to_year": profile["to_year"],
                "places": profile["places"],
            }
            for profile_id, profile in JOURNAL_PROFILES.items()
        ]
    }


@router.post("/generate")
def generate_personal_journal(payload: PersonalJournalRequest, request: Request):
    driver = request.app.state.neo4j_driver
    try:
        service = PersonalJournalService(driver)
        return service.generate(payload.profile_id, payload.year)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Personal journal generation failed")
        raise HTTPException(
            status_code=502,
            detail="Không thể tạo nhật ký từ dữ liệu lịch sử hiện có. Vui lòng thử lại.",
        ) from None
