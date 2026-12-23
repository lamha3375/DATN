
from fastapi import APIRouter, HTTPException, Query, Request

from app.services.graph_service import (
    GraphService,
    NODE_LABELS,
)

router = APIRouter(
    prefix="/api/graph",
    tags=["Knowledge Graph"]
)


# =========================================================
# GET FULL GRAPH
# =========================================================

@router.get("/")
def get_graph(
    request: Request,
    keyword: str = Query(
        default=None,
        description="Từ khóa tìm kiếm trong Knowledge Graph"
    ),
    limit: int = Query(
        default=500,
        ge=1,
        le=500
    )
):
    driver = request.app.state.neo4j_driver
    service = GraphService(driver)

    try:
        return service.get_graph(
            keyword=keyword,
            limit=limit
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi khi lấy Knowledge Graph: {str(error)}"
        )


# =========================================================
# GET GRAPH STATISTICS
# =========================================================

@router.get("/statistics")
def get_graph_statistics(request: Request):
    """
    Thống kê số lượng node và relationship trong Neo4j.
    Bao gồm thống kê theo từng nhãn và loại quan hệ.
    """

    driver = request.app.state.neo4j_driver
    service = GraphService(driver)

    try:
        return service.get_database_statistics()

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi thống kê Knowledge Graph: {str(error)}"
        )


# =========================================================
# SEARCH ENTITIES
# =========================================================

@router.get("/search")
def search_entities(
    request: Request,
    keyword: str = Query(
        ...,
        min_length=1,
        max_length=200,
        description="Từ khóa tìm kiếm"
    ),
    entity_type: str = Query(
        default=None,
        description=(
            "Loại thực thể: Person, Event, Battle, Campaign, "
            "Location, Faction, Policy, Document, Unit, "
            "Tactics, Source. Có thể truyền tên tiếng Việt."
        )
    ),
    limit: int = Query(
        default=20,
        ge=1,
        le=100
    )
):
    """
    Tìm kiếm 11 loại thực thể trong Knowledge Graph.

    - Person: Nhân vật
    - Event: Sự kiện
    - Battle: Trận đánh
    - Campaign: Chiến dịch
    - Location: Địa điểm
    - Faction: Phe phái
    - Policy: Chính sách
    - Document: Văn kiện
    - Unit: Đơn vị
    - Tactics: Chiến thuật
    - Source: Nguồn tư liệu
    """

    driver = request.app.state.neo4j_driver
    service = GraphService(driver)

    try:
        return service.search_entities(
            keyword=keyword,
            entity_type=entity_type,
            limit=limit
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi tìm kiếm thực thể: {str(error)}"
        )


# =========================================================
# GET NODE NEIGHBORS
# =========================================================

@router.get("/node/{node_id}")
def get_node_neighbors(
    node_id: str,
    request: Request,
    limit: int = Query(
        default=50,
        ge=1,
        le=100
    )
):
    """
    Lấy node trung tâm và các node có quan hệ trực tiếp.
    node_id ở đây là Neo4j elementId, không phải ID nghiệp vụ.
    """

    driver = request.app.state.neo4j_driver
    service = GraphService(driver)

    try:
        result = service.get_node_neighbors(
            node_id=node_id,
            limit=limit
        )

        if not result or not result.get("center"):
            raise HTTPException(
                status_code=404,
                detail="Không tìm thấy node trong đồ thị."
            )

        return result

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi khi lấy node lân cận: {str(error)}"
        )


# =========================================================
# GET SUPPORTED ENTITY TYPES
# =========================================================

@router.get("/types")
def get_graph_entity_types():
    """
    Trả về danh sách loại node được hệ thống hỗ trợ.
    Frontend có thể sử dụng để tạo bộ lọc.
    """

    return {
        "total": len(NODE_LABELS),
        "types": [
            {
                "label": label,
                "display_name": display_name
            }
            for label, display_name in NODE_LABELS.items()
        ]
    }


# =========================================================
# RELATIONSHIP CHALLENGE
# =========================================================

@router.get("/challenge")
def get_relationship_challenge(
    request: Request,
    count: int = Query(default=10, ge=1, le=30),
    anchor_id: str = Query(default=None, max_length=120),
):
    """Create a shuffled relationship quiz from Neo4j graph data."""
    driver = request.app.state.neo4j_driver
    service = GraphService(driver)
    try:
        return service.get_relationship_challenge(
            count=count,
            anchor_id=anchor_id,
        )
    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi tạo thử thách quan hệ: {str(error)}"
        )

