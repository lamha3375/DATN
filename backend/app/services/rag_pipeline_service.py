
from typing import Any, Dict

from app.services.retrieval_service import retrieval_service
from app.services.context_builder_service import context_builder_service
from app.services.answer_generation_service import (
    answer_generation_service
)


class RAGPipelineService:
    """
    Điều phối quy trình RAG cho Tay Son GraphRAG.

    Pipeline:
    1. Hybrid Retrieval:
       - Query Analysis
       - Vector Retrieval từ ChromaDB
       - Graph Retrieval từ Neo4j
       - Source Mapping

    2. Context Building:
       - Vector Context
       - Graph Context
       - Combined Context
       - Source Aggregation

    3. Answer Generation:
       - Sinh câu trả lời dựa trên Context
       - Kiểm tra mức độ đầy đủ của ngữ cảnh

    4. Response Aggregation:
       - Tổng hợp kết quả cho API Chat.
    """

    def __init__(self):
        self.retrieval_service = retrieval_service
        self.context_builder_service = context_builder_service
        self.answer_generation_service = answer_generation_service

    # =====================================================
    # MAIN PIPELINE
    # =====================================================

    def run(
        self,
        query: str,
        vector_top_k: int = 5,
        graph_top_k: int = 5
    ) -> Dict[str, Any]:
        """
        Thực hiện toàn bộ quy trình RAG.

        Args:
            query:
                Câu hỏi của người dùng.

            vector_top_k:
                Số lượng vector chunks tối đa được truy xuất.

            graph_top_k:
                Số lượng node tối đa được truy xuất từ Neo4j.

        Returns:
            Dictionary chứa:
            - query
            - analysis
            - retrieval
            - context
            - sources
            - answer
            - metadata
        """

        # -------------------------------------------------
        # 0. VALIDATE INPUT
        # -------------------------------------------------

        query = str(query or "").strip()

        if not query:
            raise ValueError(
                "Câu hỏi không được để trống."
            )

        vector_top_k = max(
            1,
            min(int(vector_top_k), 10)
        )

        graph_top_k = max(
            1,
            min(int(graph_top_k), 10)
        )

        # -------------------------------------------------
        # 1. HYBRID RETRIEVAL
        # -------------------------------------------------

        retrieval_result = self.retrieval_service.retrieve(
            query=query,
            vector_top_k=vector_top_k,
            graph_top_k=graph_top_k
        )

        if not isinstance(retrieval_result, dict):
            raise TypeError(
                "RetrievalService phải trả về dictionary."
            )

        retrieval_data = (
            retrieval_result.get("retrieval") or {}
        )

        vector_data = (
            retrieval_data.get("vector") or {}
        )

        graph_data = (
            retrieval_data.get("graph") or {}
        )

        vector_count = vector_data.get("count", 0)
        graph_count = graph_data.get("count", 0)

        # -------------------------------------------------
        # 2. CONTEXT BUILDING
        # -------------------------------------------------

        context_result = self.context_builder_service.build(
            retrieval_result
        )

        if not isinstance(context_result, dict):
            raise TypeError(
                "ContextBuilderService phải trả về dictionary."
            )

        context = context_result.get("context") or {}

        sources = context_result.get("sources") or []

        # -------------------------------------------------
        # 3. ANSWER GENERATION
        # -------------------------------------------------

        answer_result = self.answer_generation_service.generate(
            query=query,
            context=context
        )

        if answer_result is None:
            raise RuntimeError(
                "AnswerGenerationService không trả về kết quả."
            )

        if hasattr(answer_result, "model_dump"):
            answer_data = answer_result.model_dump()

        elif isinstance(answer_result, dict):
            answer_data = answer_result

        else:
            raise TypeError(
                "Kết quả AnswerGenerationService không hợp lệ."
            )

        # -------------------------------------------------
        # 4. METADATA
        # -------------------------------------------------

        context_metadata = (
            context_result.get("metadata") or {}
        )

        metadata = {
            **context_metadata,

            "vector_retrieved": vector_count,

            "graph_retrieved": graph_count,

            "answer_generated": bool(
                answer_data.get("answer")
            ),

            "has_sufficient_context": bool(
                answer_data.get("has_sufficient_context", False)
            ),
        }

        # -------------------------------------------------
        # 5. FINAL RESPONSE
        # -------------------------------------------------

        return {
            "query": query,

            "analysis": retrieval_result.get(
                "analysis", {}
            ),

            "retrieval": retrieval_data,

            "context": context,

            "sources": sources,

            "answer": answer_data,

            "metadata": metadata,
        }


# =========================================================
# SINGLETON
# =========================================================

rag_pipeline_service = RAGPipelineService()
