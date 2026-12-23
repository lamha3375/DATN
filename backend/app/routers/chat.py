import logging

from fastapi import APIRouter, HTTPException

from app.schemas.chat import ChatRequest, ChatResponse
from app.services.rag_pipeline_service import rag_pipeline_service


router = APIRouter(
    prefix="/api/v1/chat",
    tags=["Chat"]
)

logger = logging.getLogger(__name__)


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
        sources = answer.get("sources") or result.get("sources") or []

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
