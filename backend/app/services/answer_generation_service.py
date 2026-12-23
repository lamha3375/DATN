
import json
import logging
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types

from app.core.config import settings
from app.prompts.answer_prompt import AnswerPrompt
from app.schemas.answer import (
    AnswerResponse,
    AnswerSource,
    GeneratedAnswer
)


logger = logging.getLogger(__name__)


class AnswerGenerationService:
    """
    Sinh câu trả lời lịch sử bằng Gemini dựa trên ngữ cảnh
    được truy xuất từ ChromaDB và Neo4j.
    """

    def __init__(self):
        self.client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(
                timeout=settings.GEMINI_TIMEOUT
            )
        )
        self.model = settings.GEMINI_MODEL

    # =====================================================
    # SOURCE HANDLING
    # =====================================================

    @staticmethod
    def _normalize_source_ids(value: Any) -> List[str]:
        """Chuẩn hóa source_id hoặc source_ids thành danh sách."""

        if value is None:
            return []

        if isinstance(value, (list, tuple, set)):
            values = value
        else:
            values = str(value).split(";")

        result = []

        for item in values:
            item = str(item).strip()

            if item and item not in result:
                result.append(item)

        return result

    def _build_sources(
        self,
        vector_context: List[Dict[str, Any]]
    ) -> List[AnswerSource]:
        """
        Tổng hợp nguồn từ vector context.

        Hỗ trợ:
        - document_id
        - document_name
        - page_number
        - source_id
        - source_ids
        - sources
        """

        result = []
        seen = set()

        def add_source(
            document_name: Optional[str],
            page_number: Any,
            chunk_id: Any,
            source_id: Optional[str]
        ):
            document_name = (
                str(document_name).strip()
                if document_name else ""
            )

            source_id = (
                str(source_id).strip()
                if source_id else None
            )

            # Do not expose a technical source_id as the visible title.
            if not document_name:
                return

            key = (
                source_id,
                document_name,
                str(page_number),
                str(chunk_id)
            )

            if key in seen:
                return

            seen.add(key)

            result.append(
                AnswerSource(
                    document_name=document_name,
                    page_number=page_number,
                    chunk_id=chunk_id,
                    source_id=source_id
                )
            )

        for item in vector_context:
            if not isinstance(item, dict):
                continue

            document_name = (
                item.get("document_name")
                or item.get("filename")
                or item.get("title")
            )

            document_id = item.get("document_id")
            page_number = item.get("page_number")
            chunk_id = (
                item.get("chunk_id")
                or item.get("chunk_index")
            )

            source_ids = self._normalize_source_ids(
                item.get("source_ids")
            )

            source_id = item.get("source_id")

            if source_id:
                source_ids.extend(
                    self._normalize_source_ids(source_id)
                )

            # Nguồn đã được ánh xạ từ RetrievalService.
            mapped_sources = item.get("sources", [])

            if isinstance(mapped_sources, dict):
                mapped_sources = [mapped_sources]

            if isinstance(mapped_sources, list) and mapped_sources:
                for source in mapped_sources:
                    if not isinstance(source, dict):
                        continue

                    mapped_id = (
                        source.get("source_id")
                        or source.get("id")
                    )

                    mapped_name = (
                        source.get("title")
                        or source.get("name")
                        or source.get("document_name")
                        or document_name
                    )

                    mapped_ids = self._normalize_source_ids(
                        mapped_id
                    )

                    if mapped_ids:
                        for sid in mapped_ids:
                            add_source(
                                mapped_name,
                                source.get(
                                    "page_number",
                                    page_number
                                ),
                                chunk_id,
                                sid
                            )
                    else:
                        add_source(
                            mapped_name,
                            source.get(
                                "page_number",
                                page_number
                            ),
                            chunk_id,
                            None
                        )

            elif source_ids:
                for sid in source_ids:
                    add_source(
                        document_name,
                        page_number,
                        chunk_id,
                        sid
                    )

            else:
                add_source(
                    document_name,
                    page_number,
                    chunk_id,
                    None
                )

        return result

    # =====================================================
    # GEMINI RESPONSE PARSING
    # =====================================================

    @staticmethod
    def _parse_generated_answer(response: Any) -> GeneratedAnswer:
        """
        Chuyển kết quả Gemini thành GeneratedAnswer.

        Ưu tiên response.parsed nếu SDK đã parse theo schema.
        Nếu không có thì parse JSON từ response.text.
        """

        parsed = getattr(response, "parsed", None)

        if isinstance(parsed, GeneratedAnswer):
            return parsed

        if parsed is not None:
            if hasattr(parsed, "model_dump"):
                parsed = parsed.model_dump()

            if isinstance(parsed, dict):
                return GeneratedAnswer.model_validate(parsed)

        response_text = getattr(response, "text", None)

        if not response_text:
            raise RuntimeError(
                "Gemini không trả về nội dung."
            )

        # Gemini đôi khi trả JSON nằm trong markdown fence hoặc có
        # một đoạn dẫn ngắn trước object. Thử bóc tách trước khi báo lỗi.
        candidate = response_text.strip()
        if candidate.startswith("```"):
            candidate = candidate.split("\n", 1)[-1]
            if candidate.endswith("```"):
                candidate = candidate[:-3].strip()

        try:
            data = json.loads(candidate)
        except json.JSONDecodeError:
            start = candidate.find("{")
            end = candidate.rfind("}")
            if start >= 0 and end > start:
                try:
                    data = json.loads(candidate[start:end + 1])
                except json.JSONDecodeError:
                    data = None
            else:
                data = None

        if isinstance(data, dict):
            try:
                return GeneratedAnswer.model_validate(data)
            except Exception:
                # Nếu Gemini chỉ sai kiểu/thiếu cờ metadata nhưng vẫn có
                # câu trả lời đọc được, giữ nội dung thay vì biến thành 502.
                answer_text = data.get("answer") or data.get("response")
                if isinstance(answer_text, str) and answer_text.strip():
                    return GeneratedAnswer(
                        answer=answer_text.strip(),
                        has_sufficient_context=False,
                        is_history_related=True
                    )

        # Fallback văn bản thuần: không tự khẳng định đủ căn cứ.
        plain_text = candidate.strip()
        if plain_text and not plain_text.startswith("{"):
            return GeneratedAnswer(
                answer=plain_text,
                has_sufficient_context=False,
                is_history_related=True
            )

        raise RuntimeError("Gemini trả về định dạng câu trả lời không hợp lệ.")

    # =====================================================
    # ANSWER GENERATION
    # =====================================================

    def generate(
        self,
        query: str,
        context: Dict[str, Any]
    ) -> AnswerResponse:

        # -------------------------------------------------
        # 1. VALIDATE INPUT
        # -------------------------------------------------

        query = str(query or "").strip()

        if not query:
            raise ValueError(
                "Câu hỏi không được để trống."
            )

        if not isinstance(context, dict):
            raise ValueError(
                "Context phải có kiểu dữ liệu dict."
            )

        combined_context = context.get(
            "combined_context", ""
        )

        if not isinstance(combined_context, str):
            combined_context = str(
                combined_context or ""
            )

        vector_context = context.get(
            "vector_context", []
        )

        if not isinstance(vector_context, list):
            vector_context = []

        # -------------------------------------------------
        # 2. BUILD SOURCES
        # -------------------------------------------------

        sources = self._build_sources(
            vector_context
        )

        # -------------------------------------------------
        # 3. CHECK CONTEXT
        # -------------------------------------------------

        if not combined_context.strip():
            return AnswerResponse(
                query=query,
                answer=(
                    "Hiện tại hệ thống chưa tìm thấy dữ liệu "
                    "lịch sử phù hợp để trả lời câu hỏi."
                ),
                sources=[],
                has_sufficient_context=False,
                is_history_related=True
            )

        # -------------------------------------------------
        # 4. BUILD PROMPT
        # -------------------------------------------------

        prompt = AnswerPrompt.build_prompt(
            query=query,
            context=combined_context
        )

        # -------------------------------------------------
        # 5. CALL GEMINI
        # -------------------------------------------------

        try:
            response = self.client.models.generate_content(
                model=self.model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    temperature=0.2,
                    response_mime_type="application/json",
                    response_schema=GeneratedAnswer
                )
            )

            generated_data = self._parse_generated_answer(
                response
            )

            is_history_related = bool(
                generated_data.is_history_related
            )

            # Không gắn nguồn lịch sử nếu câu hỏi nằm ngoài
            # phạm vi lịch sử Việt Nam / Tây Sơn.
            if not is_history_related:
                sources = []

            return AnswerResponse(
                query=query,
                answer=generated_data.answer,
                sources=sources,
                has_sufficient_context=(
                    bool(
                        generated_data.has_sufficient_context
                    )
                    if is_history_related
                    else False
                ),
                is_history_related=is_history_related
            )

        except Exception:
            # Gemini có thể tạm thời timeout, giới hạn quota hoặc trả lỗi upstream.
            # Không làm mất phần tư liệu đã truy xuất thành công: trả về bản trích
            # ngữ cảnh có cảnh báo rõ ràng, kèm nguồn, thay vì đẩy toàn bộ chat thành 502.
            logger.exception("Gemini generation failed; returning retrieved context fallback")
            fallback_context = combined_context.strip()
            if not fallback_context:
                fallback_context = "Dữ liệu truy xuất hiện chưa có đoạn tư liệu đủ để hiển thị."

            fallback_context = fallback_context[:5000]
            return AnswerResponse(
                query=query,
                answer=(
                    "Dịch vụ tổng hợp câu trả lời AI đang tạm thời gián đoạn. "
                    "Hệ thống vẫn truy xuất được phần tư liệu dưới đây; "
                    "đây là ngữ cảnh tham khảo, chưa phải câu trả lời đã được tổng hợp.\n\n"
                    + fallback_context
                ),
                sources=sources,
                has_sufficient_context=False,
                is_history_related=True
            )


# =========================================================
# SINGLETON
# =========================================================

answer_generation_service = AnswerGenerationService()
