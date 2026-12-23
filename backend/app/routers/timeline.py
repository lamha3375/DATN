from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request

from app.services.timeline_service import TimelineService


router = APIRouter(
    prefix="/api/timeline",
    tags=["Timeline"]
)


@router.get("/")
def get_timeline(
    request: Request,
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

    Sử dụng cùng Neo4j driver được khởi tạo trong FastAPI lifespan,
    tránh truy cập singleton connection riêng và bảo đảm vòng đời
    kết nối thống nhất với các router còn lại.
    """
    driver = getattr(request.app.state, "neo4j_driver", None)

    if driver is None:
        raise HTTPException(
            status_code=503,
            detail="Neo4j chưa được kết nối."
        )

    if (
        start_year is not None
        and end_year is not None
        and start_year > end_year
    ):
        raise HTTPException(
            status_code=400,
            detail="Năm bắt đầu không được lớn hơn năm kết thúc."
        )

    try:
        service = TimelineService(driver)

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
        ) from exc

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Lỗi khi truy xuất dòng thời gian."
        ) from None
