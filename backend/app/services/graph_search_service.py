
import re
import unicodedata
from typing import Dict, List, Any, Optional, Tuple

from app.services.graph_service import GraphService


class GraphSearchService:

    MAX_ENTITY_RESULTS = 10
    MAX_RELATIONSHIPS = 30
    MAX_NEIGHBORS = 50

    # Các trường tên theo schema mới
    NAME_FIELDS = (
        "name",
        "event_name",
        "title",
        "fullName",
        "full_name",
        "entity",
        "ten",
        "alias",
        "filename",
    )

    # Các trường bổ trợ khi tìm kiếm
    SEARCH_FIELDS = (
        "name",
        "event_name",
        "title",
        "alias",
        "role",
        "description",
        "bio",
        "rag_text",
        "historical_context",
        "historical_assessment",
        "location",
        "result",
        "significance",
        "source_ids",
        "related_event_ids",
        "commander_ids",
        "tags",
    )

    def __init__(self, graph_service: GraphService):
        self.graph_service = graph_service

    # =====================================================
    # 1. SEARCH ENTITIES
    # =====================================================

    def search_entities(
        self,
        keywords: List[str],
        limit: int = MAX_ENTITY_RESULTS
    ) -> List[Dict[str, Any]]:

        keywords = [
            str(keyword).strip()
            for keyword in (keywords or [])
            if keyword and str(keyword).strip()
        ]

        if not keywords:
            return []

        limit = max(1, min(int(limit), self.MAX_ENTITY_RESULTS))

        # Search directly in Neo4j instead of searching a truncated
        # visualization graph. get_graph(limit=500) only returns a
        # subset of nodes and silently hides entities outside that subset.
        candidates_by_id = {}

        for keyword in keywords:
            result = self.graph_service.search_entities(
                keyword=keyword,
                entity_type=None,
                limit=max(limit * 5, limit)
            )

            for raw in result.get("results", []):
                node_id = raw.get("node_id")
                properties = raw.get("properties") or {}
                name = self._get_node_name(properties)

                if node_id is None or not name:
                    continue

                score, matched_terms = self._calculate_match_score(
                    name=name,
                    properties=properties,
                    keywords=keywords,
                )

                if score <= 0:
                    continue

                current = candidates_by_id.get(node_id)
                candidate = {
                    "id": node_id,
                    "business_id": raw.get("business_id"),
                    "name": name,
                    "labels": raw.get("labels", []),
                    "display_labels": raw.get(
                        "display_labels",
                        raw.get("labels", [])
                    ),
                    "properties": properties,
                    "score": score,
                    "matched_terms": matched_terms,
                }

                if current is None or candidate["score"] > current["score"]:
                    candidates_by_id[node_id] = candidate

        candidates = list(candidates_by_id.values())
        candidates.sort(
            key=lambda item: (
                -item["score"],
                item["name"].lower()
            )
        )

        return candidates[:limit]

    # =====================================================
    # 2. SEARCH RELATIONSHIPS
    # =====================================================

    def search_relationships(
        self,
        node_id: str,
        limit: int = MAX_RELATIONSHIPS
    ) -> Dict[str, Any]:

        limit = max(
            1,
            min(int(limit), self.MAX_RELATIONSHIPS)
        )

        graph = self.graph_service.get_node_neighbors(
            node_id=node_id,
            limit=limit
        )

        if not graph or not graph.get("center"):
            return {
                "center": None,
                "nodes": [],
                "relationships": [],
            }

        relationships = []

        for edge in graph.get("edges", []):

            edge_type = edge.get("type", "UNKNOWN")

            relationships.append({
                "id": edge.get("id"),
                "business_id": edge.get("business_id"),
                "source": edge.get("source"),
                "target": edge.get("target"),
                "type": edge_type,
                "display_type": edge.get(
                    "display_type",
                    self.graph_service.display_relationship_type(
                        edge_type
                    )
                ),
                "properties": edge.get("properties", {}),
            })

        return {
            "center": graph["center"],
            "nodes": graph.get("nodes", []),
            "relationships": relationships,
        }

    # =====================================================
    # 3. EXPAND NEIGHBORS
    # =====================================================

    def expand_neighbors(
        self,
        entity_ids: List[str],
        limit: int = MAX_NEIGHBORS
    ) -> Dict[str, Any]:

        if not entity_ids:
            return {
                "nodes": [],
                "relationships": [],
            }

        limit = max(
            1,
            min(int(limit), self.MAX_NEIGHBORS)
        )

        all_nodes = {}
        all_relationships = {}

        for entity_id in entity_ids:

            result = self.search_relationships(
                node_id=entity_id,
                limit=limit
            )

            for node in result["nodes"]:

                node_id = node.get("id")

                if node_id is not None:
                    all_nodes[node_id] = node

            for edge in result["relationships"]:

                edge_id = edge.get("id")

                if edge_id is not None:
                    key = ("relationship", edge_id)
                else:
                    key = (
                        edge.get("source"),
                        edge.get("target"),
                        edge.get("type"),
                    )

                all_relationships[key] = edge

        return {
            "nodes": list(all_nodes.values()),
            "relationships": list(all_relationships.values()),
        }

    # =====================================================
    # 4. MAIN GRAPH SEARCH
    # =====================================================

    def search(
        self,
        keywords: List[str],
        intent: str = "entity_query",
        entity_limit: int = MAX_ENTITY_RESULTS,
        relationship_limit: int = MAX_RELATIONSHIPS
    ) -> Dict[str, Any]:

        entities = self.search_entities(
            keywords=keywords,
            limit=entity_limit
        )

        entity_ids = [
            entity["id"]
            for entity in entities
        ]

        relationships = {
            "nodes": [],
            "relationships": [],
        }

        should_expand = intent in {
            "relationship_query",
            "event_query",
            "reasoning_query",
        }

        if should_expand and entity_ids:

            relationships = self.expand_neighbors(
                entity_ids=entity_ids,
                limit=relationship_limit
            )

        # Gộp node, tránh trùng ID
        all_nodes = {
            node["id"]: node
            for node in relationships["nodes"]
            if node.get("id") is not None
        }

        for entity in entities:

            all_nodes[entity["id"]] = {
                "id": entity["id"],
                "business_id": entity.get("business_id"),
                "name": entity["name"],
                "labels": entity["labels"],
                "display_labels": entity.get(
                    "display_labels",
                    entity["labels"]
                ),
                "properties": entity["properties"],
            }

        return {
            "query_entities": entities,
            "related_entities": list(all_nodes.values()),
            "relationships": relationships["relationships"],
            "metadata": {
                "intent": intent,
                "entity_count": len(entities),
                "related_entity_count": len(all_nodes),
                "relationship_count": len(
                    relationships["relationships"]
                ),
            },
        }

    # =====================================================
    # 5. GET NODE NAME
    # =====================================================

    def _get_node_name(
        self,
        properties: Dict[str, Any]
    ) -> Optional[str]:

        if not properties:
            return None

        for field in self.NAME_FIELDS:

            value = properties.get(field)

            if value is None:
                continue

            if isinstance(value, list):
                value = next(
                    (
                        item for item in value
                        if item is not None and str(item).strip()
                    ),
                    None
                )

            if value is not None:

                name = str(value).strip()

                if name:
                    return name

        return None

    # =====================================================
    # 6. MATCH SCORING
    # =====================================================

    def _calculate_match_score(
        self,
        name: str,
        properties: Dict[str, Any],
        keywords: List[str]
    ) -> Tuple[int, List[str]]:

        normalized_name = self._normalize(name)

        score = 0
        matched_terms = []

        for keyword in keywords:

            normalized_keyword = self._normalize(keyword)

            if not normalized_keyword:
                continue

            # Ưu tiên khớp chính xác tên node
            if normalized_keyword == normalized_name:
                score += 10
                matched_terms.append(keyword)
                continue

            # Khớp một phần tên node
            if normalized_keyword in normalized_name:
                score += 5
                matched_terms.append(keyword)
                continue

            # Tìm trong các thuộc tính quan trọng
            for field in self.SEARCH_FIELDS:

                value = properties.get(field)

                if value is None:
                    continue

                values = value if isinstance(value, list) else [value]

                found = False

                for item in values:

                    if not isinstance(item, (str, int, float)):
                        continue

                    normalized_value = self._normalize(str(item))

                    if normalized_keyword in normalized_value:
                        score += 2
                        matched_terms.append(keyword)
                        found = True
                        break

                if found:
                    break

        return score, list(dict.fromkeys(matched_terms))

    # =====================================================
    # 7. NORMALIZE VIETNAMESE TEXT
    # =====================================================

    @staticmethod
    def _normalize(text: str) -> str:

        text = str(text).lower().strip()

        # Chuẩn hóa Unicode và bỏ dấu tiếng Việt
        text = unicodedata.normalize("NFD", text)

        text = "".join(
            char for char in text
            if unicodedata.category(char) != "Mn"
        )

        # Xử lý riêng chữ đ
        text = text.replace("đ", "d")

        # Chuẩn hóa khoảng trắng và ký tự phân cách
        text = re.sub(r"[^\w\s]", " ", text)

        return " ".join(text.split())
