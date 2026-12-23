
import json
import re
from typing import Any, Dict, List, Optional


class ContextBuilderService:
    """
    Xây dựng ngữ cảnh từ kết quả Hybrid Retrieval.

    Bao gồm:
    - Vector Context từ ChromaDB.
    - Graph Context từ Neo4j.
    - Combined Context cho LLM.
    - Tổng hợp Source duy nhất từ metadata của các PDF chunks.

    Schema Source mới:
    source_id, title, author, publication_year,
    source_type, edition_type, link, relevance_note, note_page.
    """

    MAX_VECTOR_RESULTS = 10
    MAX_GRAPH_RESULTS = 10
    MAX_CONTEXT_LENGTH = 20000

    def __init__(self):
        pass

    # =====================================================
    # 1. NORMALIZATION
    # =====================================================

    @staticmethod
    def _normalize_text(text: Any) -> str:
        if text is None:
            return ""

        text = str(text).strip().lower()
        text = re.sub(r"\s+", " ", text)

        return text

    @staticmethod
    def _safe_string(value: Any) -> str:
        if value is None:
            return ""

        if isinstance(value, (dict, list)):
            return json.dumps(
                value,
                ensure_ascii=False,
                default=str,
            )

        return str(value)

    @staticmethod
    def _normalize_id_list(value: Any) -> List[str]:
        """
        Chuẩn hóa source_id/source_ids về danh sách ID.

        Hỗ trợ:
        - SRC_001
        - ["SRC_001", "SRC_002"]
        - "SRC_001;SRC_002"
        """

        if value is None:
            return []

        if isinstance(value, (list, tuple, set)):
            values = value

        elif isinstance(value, str):
            values = re.split(r"[;,]", value)

        else:
            values = [value]

        results = []
        seen = set()

        for item in values:
            if item is None:
                continue

            source_id = str(item).strip()

            if not source_id or source_id in seen:
                continue

            seen.add(source_id)
            results.append(source_id)

        return results

    # =====================================================
    # 2. SOURCE HELPERS
    # =====================================================

    @staticmethod
    def _get_source_id(source: Dict[str, Any]) -> str:
        source_id = (
            source.get("source_id")
            or source.get("id")
        )

        return str(source_id).strip() if source_id else ""

    @staticmethod
    def _get_source_name(source: Dict[str, Any]) -> str:
        """
        Ưu tiên title theo schema Sources_Catalog mới.
        """

        for field in (
            "title",
            "name",
            "document_name",
            "filename",
            "file",
        ):
            value = source.get(field)

            if value:
                return str(value).strip()

        return "Không rõ tên nguồn"

    @staticmethod
    def _merge_unique_values(
        current: List[Any],
        new_values: List[Any]
    ) -> List[Any]:

        for value in new_values:
            if value is None or value == "":
                continue

            if value not in current:
                current.append(value)

        return current

    def _collect_unique_sources(
        self,
        vector_context: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """
        Tổng hợp Source từ các vector chunks.

        - Một Source xuất hiện ở nhiều chunk chỉ trả một lần.
        - Một PDF có thể liên kết nhiều Source.
        - Hỗ trợ cả source_id, source_ids và sources.
        - Giữ lại document_names và pages của từng Source.
        """

        unique_sources = {}

        for item in vector_context:

            item_sources = item.get("sources") or []

            if not isinstance(item_sources, list):
                item_sources = []

            # Lấy danh sách source ID từ metadata.
            source_ids = self._normalize_id_list(
                item.get("source_ids")
            )

            source_ids.extend(
                source_id
                for source_id in self._normalize_id_list(
                    item.get("source_id")
                )
                if source_id not in source_ids
            )

            # Lấy thông tin Source đã được ánh xạ.
            normalized_sources = []

            for source in item_sources:

                if not isinstance(source, dict):
                    continue

                source_id = self._get_source_id(source)

                if not source_id:
                    continue

                normalized_sources.append(source)

                if source_id not in source_ids:
                    source_ids.append(source_id)

            document_name = item.get("document_name")
            page_number = item.get("page_number")

            for source_id in source_ids:

                if source_id not in unique_sources:

                    source_info = next(
                        (
                            source
                            for source in normalized_sources
                            if self._get_source_id(source) == source_id
                        ),
                        {}
                    )

                    unique_sources[source_id] = {
                        **source_info,
                        "source_id": source_id,
                        "title": self._get_source_name(source_info)
                        if source_info and self._get_source_name(source_info) != "Không rõ tên nguồn"
                        else (document_name or "Nguồn tư liệu chưa đối chiếu"),
                        "document_names": [],
                        "pages": [],
                    }

                current = unique_sources[source_id]

                if document_name:
                    self._merge_unique_values(
                        current["document_names"],
                        [document_name]
                    )

                if page_number is not None:
                    self._merge_unique_values(
                        current["pages"],
                        [page_number]
                    )

        results = list(unique_sources.values())

        for source in results:
            source["pages"].sort(
                key=lambda value: str(value)
            )

        return results

    # =====================================================
    # 3. VECTOR CONTEXT
    # =====================================================

    def build_vector_context(
        self,
        vector_results: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:

        if not vector_results:
            return []

        sorted_results = sorted(
            vector_results,
            key=lambda item: float(
                item.get("distance")
                if item.get("distance") is not None
                else float("inf")
            ),
        )

        results = []
        seen_contents = set()

        for item in sorted_results:

            content = str(
                item.get("content") or ""
            ).strip()

            if not content:
                continue

            normalized_content = self._normalize_text(content)

            if normalized_content in seen_contents:
                continue

            seen_contents.add(normalized_content)

            sources = item.get("sources") or []

            if not isinstance(sources, list):
                sources = []

            sources = [
                source
                for source in sources
                if isinstance(source, dict)
            ]

            source_ids = self._normalize_id_list(
                item.get("source_ids")
            )

            source_id = item.get("source_id")

            if source_id:
                for value in self._normalize_id_list(source_id):
                    if value not in source_ids:
                        source_ids.append(value)

            results.append({
                "chunk_id": item.get("chunk_id"),
                "document_id": item.get("document_id"),
                "document_name": item.get("document_name"),
                "source_id": source_id,
                "source_ids": source_ids,
                "sources": sources,
                "content_hash": item.get("content_hash"),
                "token_count": item.get("token_count"),
                "page_number": item.get("page_number"),
                "chunk_index": item.get("chunk_index"),
                "content": content,
                "distance": item.get("distance"),
                "similarity": item.get("similarity"),
            })

            if len(results) >= self.MAX_VECTOR_RESULTS:
                break

        return results

    # =====================================================
    # 4. GRAPH CONTEXT
    # =====================================================

    def build_graph_context(
        self,
        graph_results: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:

        if not graph_results:
            return []

        sorted_results = sorted(
            graph_results,
            key=lambda item: float(
                item.get("score") or 0
            ),
            reverse=True,
        )

        results = []
        seen_nodes = set()

        for item in sorted_results:

            node_id = item.get("node_id")

            properties = item.get("properties") or {}
            labels = item.get("labels") or []

            if not isinstance(properties, dict):
                properties = {}

            if not isinstance(labels, list):
                labels = [str(labels)]

            if node_id is not None:
                node_key = str(node_id)

            else:
                business_id = (
                    properties.get("id")
                    or properties.get("event_id")
                    or properties.get("source_id")
                    or properties.get("battle_id")
                    or properties.get("campaign_id")
                    or properties.get("location_id")
                    or properties.get("faction_id")
                    or properties.get("policy_id")
                    or properties.get("document_id")
                    or properties.get("unit_id")
                    or properties.get("tactic_id")
                )

                node_key = (
                    f"{labels}:{business_id}"
                    if business_id
                    else (
                        str(labels)
                        + self._normalize_text(
                            properties.get("name")
                            or properties.get("event_name")
                            or properties.get("title")
                        )
                    )
                )

            if node_key in seen_nodes:
                continue

            seen_nodes.add(node_key)

            relationships = []

            for relationship in item.get("relationships") or []:

                if not isinstance(relationship, dict):
                    continue

                target = relationship.get("target") or {}

                if not isinstance(target, dict):
                    target = {}

                target_properties = (
                    target.get("properties") or {}
                )

                if not isinstance(target_properties, dict):
                    target_properties = {}

                relationships.append({
                    "type": relationship.get("type"),
                    "direction": relationship.get("direction"),
                    "target": {
                        "id": target.get("id"),
                        "labels": target.get("labels") or [],
                        "name": (
                            target.get("name")
                            or target_properties.get("name")
                            or target_properties.get("event_name")
                            or target_properties.get("title")
                        ),
                        "properties": target_properties,
                    },
                })

            results.append({
                "node_id": node_id,
                "labels": labels,
                "properties": properties,
                "score": item.get("score", 0),
                "matched_terms": item.get("matched_terms") or [],
                "relationships": relationships,
            })

            if len(results) >= self.MAX_GRAPH_RESULTS:
                break

        return results

    # =====================================================
    # 5. FORMAT VECTOR CONTEXT
    # =====================================================

    def format_vector_context(
        self,
        vector_context: List[Dict[str, Any]],
    ) -> str:

        sections = []

        for index, item in enumerate(
            vector_context,
            start=1
        ):

            document_name = (
                item.get("document_name") or "Không rõ"
            )

            page_number = item.get("page_number")
            chunk_index = item.get("chunk_index")

            source_lines = []

            known_source_ids = set()

            for source in item.get("sources") or []:

                source_id = self._get_source_id(source)

                source_name = self._get_source_name(source)

                if source_id:
                    known_source_ids.add(source_id)

                    source_lines.append(
                        f"- {source_id}: {source_name}"
                    )

            # Bổ sung ID nguồn chưa có thông tin chi tiết.
            source_ids = self._normalize_id_list(
                item.get("source_ids")
            )

            for source_id in source_ids:

                if source_id not in known_source_ids:
                    source_lines.append(
                        f"- {source_id}: Chưa đối chiếu được thông tin nguồn"
                    )

            source_text = (
                "\n".join(source_lines)
                if source_lines
                else "Chưa đối chiếu được nguồn thư mục."
            )

            sections.append(
                f"[Tài liệu {index}]\n"
                f"Document ID: {item.get('document_id')}\n"
                f"Tên PDF: {document_name}\n"
                f"Nguồn tham khảo:\n{source_text}\n"
                f"Trang: {page_number}\n"
                f"Chunk: {chunk_index}\n"
                f"Nội dung:\n{item['content']}"
            )

        return "\n\n".join(sections)

    # =====================================================
    # 6. FORMAT GRAPH CONTEXT
    # =====================================================

    def format_graph_context(
        self,
        graph_context: List[Dict[str, Any]],
    ) -> str:

        sections = []

        for index, node in enumerate(
            graph_context,
            start=1
        ):

            properties = node.get("properties") or {}

            lines = [
                f"[Thực thể {index}]",
                f"Node ID: {node.get('node_id')}",
                f"Labels: {', '.join(node.get('labels') or [])}",
                f"Score: {node.get('score')}",
            ]

            if node.get("matched_terms"):
                lines.append(
                    "Matched terms: "
                    + ", ".join(
                        str(term)
                        for term in node["matched_terms"]
                    )
                )

            lines.append("Thuộc tính:")

            for key, value in properties.items():

                lines.append(
                    f"- {key}: {self._safe_string(value)}"
                )

            relationships = node.get("relationships") or []

            if relationships:

                lines.append("Các quan hệ:")

                for relationship in relationships:

                    target = relationship.get("target") or {}

                    direction = relationship.get("direction")

                    relation_type = relationship.get("type")

                    target_name = (
                        target.get("name")
                        or target.get("id")
                        or "Không rõ"
                    )

                    if direction == "outgoing":

                        relation_text = (
                            f"Node hiện tại --{relation_type}--> "
                            f"{target_name}"
                        )

                    elif direction == "incoming":

                        relation_text = (
                            f"{target_name} --{relation_type}--> "
                            "Node hiện tại"
                        )

                    else:

                        relation_text = (
                            f"Node hiện tại --{relation_type}-- "
                            f"{target_name}"
                        )

                    lines.append(f"- {relation_text}")

                    target_properties = (
                        target.get("properties") or {}
                    )

                    for key, value in target_properties.items():

                        lines.append(
                            f"  {key}: {self._safe_string(value)}"
                        )

            sections.append("\n".join(lines))

        return "\n\n".join(sections)

    # =====================================================
    # 7. BUILD COMBINED CONTEXT
    # =====================================================

    def build_combined_context(
        self,
        vector_context: str,
        graph_context: str,
    ) -> str:

        combined = (
            "=== VECTOR CONTEXT ===\n"
            f"{vector_context or 'Không có dữ liệu vector.'}\n\n"
            "=== GRAPH CONTEXT ===\n"
            f"{graph_context or 'Không có dữ liệu graph.'}"
        )

        if len(combined) > self.MAX_CONTEXT_LENGTH:
            combined = combined[:self.MAX_CONTEXT_LENGTH]

        return combined

    # =====================================================
    # 8. MAIN CONTEXT BUILDER
    # =====================================================

    def build(
        self,
        retrieval_result: Dict[str, Any],
    ) -> Dict[str, Any]:

        if not isinstance(retrieval_result, dict):
            raise TypeError(
                "retrieval_result phải là dictionary."
            )

        query = str(
            retrieval_result.get("query") or ""
        ).strip()

        if not query:
            raise ValueError(
                "Không tìm thấy câu truy vấn trong retrieval_result."
            )

        retrieval = retrieval_result.get("retrieval") or {}

        vector_data = retrieval.get("vector") or {}
        graph_data = retrieval.get("graph") or {}

        vector_results = (
            vector_data.get("results") or []
        )

        graph_results = (
            graph_data.get("results") or []
        )

        # 1. Vector Context
        vector_context = self.build_vector_context(
            vector_results
        )

        # 2. Graph Context
        graph_context = self.build_graph_context(
            graph_results
        )

        # 3. Tổng hợp Source duy nhất
        sources = self._collect_unique_sources(
            vector_context
        )

        # 4. Format Vector và Graph
        formatted_vector = self.format_vector_context(
            vector_context
        )

        formatted_graph = self.format_graph_context(
            graph_context
        )

        # 5. Combined Context
        combined_context = self.build_combined_context(
            formatted_vector,
            formatted_graph,
        )

        # 6. Metadata
        document_ids = {
            item.get("document_id")
            for item in vector_context
            if item.get("document_id")
        }

        return {
            "query": query,

            "context": {
                "vector_context": vector_context,
                "graph_context": graph_context,
                "combined_context": combined_context,
                "sources": sources,
            },

            "sources": sources,

            "metadata": {
                "vector_count": len(vector_context),
                "graph_count": len(graph_context),
                "source_count": len(sources),
                "unique_document_count": len(document_ids),
                "combined_context_length": len(combined_context),
            },
        }


# Singleton
context_builder_service = ContextBuilderService()
