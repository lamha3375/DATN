from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field


router = APIRouter(prefix="/api/media", tags=["Media"])


class ImageSelection(BaseModel):
    image_url: str = Field(min_length=12, max_length=2000)
    source_url: str = Field(min_length=12, max_length=2000)
    title: str = Field(default="", max_length=500)
    author: str = Field(default="", max_length=500)
    license: str = Field(default="", max_length=200)
    license_url: str = Field(default="", max_length=2000)


def _validate_commons_urls(payload: ImageSelection):
    image = urlsplit(payload.image_url)
    source = urlsplit(payload.source_url)

    if image.scheme != "https" or image.hostname != "upload.wikimedia.org":
        raise HTTPException(
            status_code=400,
            detail="Ảnh phải được lưu trữ trên upload.wikimedia.org."
        )

    if source.scheme != "https" or source.hostname not in {
        "commons.wikimedia.org",
        "www.wikimedia.org",
    }:
        raise HTTPException(
            status_code=400,
            detail="Trang nguồn ảnh phải thuộc Wikimedia Commons."
        )


def _save_image(request: Request, label: str, id_field: str, entity_id: str, payload: ImageSelection):
    _validate_commons_urls(payload)
    driver = getattr(request.app.state, "neo4j_driver", None)
    if driver is None:
        raise HTTPException(status_code=503, detail="Neo4j chưa được kết nối.")

    query = f"""
    MATCH (n:{label})
    WHERE coalesce(n.{id_field}, n.id) = $entity_id
    SET n.image_url = $image_url,
        n.image_source_url = $source_url,
        n.image_title = $title,
        n.image_author = $author,
        n.image_license = $license,
        n.image_license_url = $license_url
    RETURN coalesce(n.name, n.event_name, n.full_name) AS name
    """

    try:
        from app.core.config import settings
        with driver.session(database=settings.NEO4J_DATABASE) as session:
            record = session.run(
                query,
                entity_id=entity_id,
                image_url=payload.image_url,
                source_url=payload.source_url,
                title=payload.title,
                author=payload.author,
                license=payload.license,
                license_url=payload.license_url,
            ).single()
    except Exception:
        raise HTTPException(status_code=500, detail="Không thể lưu ảnh vào Neo4j.") from None

    if not record:
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ cần cập nhật.")

    return {
        "success": True,
        "entity_id": entity_id,
        "name": record["name"],
        "image_url": payload.image_url,
        "image_source_url": payload.source_url,
        "image_author": payload.author,
        "image_license": payload.license,
        "image_license_url": payload.license_url,
    }


@router.put("/person/{entity_id}")
def update_person_image(entity_id: str, payload: ImageSelection, request: Request):
    """Lưu ảnh Wikimedia Commons vào hồ sơ nhân vật."""
    return _save_image(request, "Person", "id", entity_id, payload)


@router.put("/event/{entity_id}")
def update_event_image(entity_id: str, payload: ImageSelection, request: Request):
    """Lưu ảnh Wikimedia Commons vào hồ sơ sự kiện."""
    return _save_image(request, "Event", "event_id", entity_id, payload)
