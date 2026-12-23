import logging
from concurrent.futures import TimeoutError as FutureTimeoutError

from fastapi import APIRouter, HTTPException

from app.schemas.chat import ChatRequest, ChatResponse
from app.services.rag_pipeline_service import rag_pipeline_service


router = APIRouter(
    prefix="/api/v1/chat",
    tags=["Chat"]
)

logger = logging.getLogger(__name__)

def _normalize_sources(raw_sources):
    """Chuẩn hóa cả nguồn theo chunk và nguồn tổng hợp từ Source catalog."""
    if not isinstance(raw_sources, list):
        return []

    normalized = []

    for raw in raw_sources:
        if hasattr(raw, "model_dump"):
            raw = raw.model_dump()

        if not isinstance(raw, dict):
            continue

        document_names = raw.get("document_names") or []
        if not isinstance(document_names, list):
            document_names = [document_names]

        document_names = [
            str(name).strip()
            for name in document_names
            if name is not None and str(name).strip()
        ]

        pages = raw.get("pages") or []
        if not isinstance(pages, list):
            pages = [pages]

        pages = [page for page in pages if page is not None and str(page).strip()]

        title = (
            raw.get("title")
            or raw.get("source_title")
            or raw.get("document_title")
            or raw.get("document_name")
            or raw.get("name")
            or (document_names[0] if document_names else None)
        )

        if not title:
            continue

        normalized.append({
            "document_name": str(
                raw.get("document_name") or title
            ),
            "page_number": (
                raw.get("page_number")
                if raw.get("page_number") is not None
                else (pages[0] if pages else None)
            ),
            "chunk_id": raw.get("chunk_id"),
            "source_id": raw.get("source_id") or raw.get("id"),
            "title": str(title),
            "author": raw.get("author"),
            "year": raw.get("year") or raw.get("publication_year"),
            "link": raw.get("link"),
            "document_names": document_names,
            "pages": pages,
        })

    return normalized




@router.post(
    "",
    response_model=ChatResponse,
    summary="Chat với hệ thống Tây Sơn GraphRAG",
    description=(
        "Truy xuất dữ liệu lịch sử từ Neo4j và ChromaDB, "
        "sau đó sử dụng Gemini để tạo câu trả lời."
    )
)
def chat(request: ChatRequest):
    """Tiếp nhận câu hỏi và thực hiện Hybrid RAG/GraphRAG."""

    query = (request.query or "").strip()

    if not query:
        raise HTTPException(
            status_code=400,
            detail="Câu hỏi không được để trống."
        )

    try:
        result = rag_pipeline_service.run(
            query=query,
            vector_top_k=request.vector_top_k,
            graph_top_k=request.graph_top_k
        )

        if not isinstance(result, dict):
            raise RuntimeError(
                "RAG Pipeline trả về dữ liệu không hợp lệ."
            )

        answer = result.get("answer")
        if not isinstance(answer, dict):
            raise RuntimeError(
                "Kết quả Answer Generation không hợp lệ."
            )

        answer_text = answer.get("answer")
        if not isinstance(answer_text, str) or not answer_text.strip():
            raise RuntimeError(
                "Answer Generation không trả về nội dung câu trả lời."
            )

        # ContextBuilderService tổng hợp nguồn ở cấp pipeline.
        # AnswerGenerationService có thể không lặp lại trường sources;
        # ưu tiên nguồn của answer nếu có, sau đó dùng nguồn pipeline.
        # Nguồn từ ContextBuilder đã được ánh xạ với Source catalog,
        # gồm tiêu đề/tác giả/liên kết và danh sách PDF/trang.
        # Chỉ dùng nguồn thô từ AnswerGeneration làm fallback khi
        # ContextBuilder không có nguồn đã tổng hợp.
        sources = _normalize_sources(
            result.get("sources") or answer.get("sources") or []
        )

        metadata = result.get("metadata") or {}

        return ChatResponse(
            query=query,
            answer=answer_text.strip(),
            sources=sources,
            has_sufficient_context=bool(
                answer.get(
                    "has_sufficient_context",
                    metadata.get("has_sufficient_context", False)
                )
            ),
            is_history_related=bool(
                answer.get("is_history_related", True)
            ),
            metadata=metadata
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except (TimeoutError, FutureTimeoutError) as exc:
        logger.exception("Chat pipeline timed out")
        raise HTTPException(
            status_code=504,
            detail="Hệ thống mất quá nhiều thời gian để xử lý. Vui lòng thử lại với câu hỏi ngắn hơn."
        ) from exc

    except HTTPException:
        raise

    except Exception:
        logger.exception("Lỗi khi xử lý yêu cầu Chat")
        raise HTTPException(
            status_code=502,
            detail=(
                "Không thể xử lý câu hỏi hiện tại. "
                "Vui lòng thử lại."
            )
        ) from None
