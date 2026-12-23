
from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from app.services.timeline_service import TimelineService
from app.core.neo4j_connection import neo4j_connection


router = APIRouter(
    prefix="/api/timeline",
    tags=["Timeline"]
)


def get_timeline_service() -> TimelineService:
    """
    Khởi tạo TimelineService từ Neo4j driver.
    """
    return TimelineService(neo4j_connection.driver)


@router.get("/")
def get_timeline(
    start_year: Optional[int] = Query(
        default=None,
        description="Năm bắt đầu"
    ),
    end_year: Optional[int] = Query(
        default=None,
        description="Năm kết thúc"
    ),
    keyword: Optional[str] = Query(
        default=None,
        description="Từ khóa tìm kiếm sự kiện"
    ),
    limit: int = Query(
        default=500,
        ge=1,
        le=1000,
        description="Số lượng sự kiện tối đa"
    )
):
    """
    Lấy danh sách sự kiện theo dòng thời gian.

    Hỗ trợ:
    - Lọc theo khoảng năm.
    - Tìm kiếm theo từ khóa.
    - Lấy nhân vật liên quan.
    - Lấy địa điểm liên quan.
    - Nhóm sự kiện theo năm.
    """

    try:
        service = get_timeline_service()

        result = service.get_timeline(
            start_year=start_year,
            end_year=end_year,
            keyword=keyword,
            limit=limit
        )

        return {
            "success": True,
            "total": result["total"],
            "start_year": result["start_year"],
            "end_year": result["end_year"],
            "data": result["data"]
        }

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi khi truy xuất dòng thời gian: {str(exc)}"
        )
