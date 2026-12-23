
import logging
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.neo4j_connection import neo4j_connection
from app.schemas.search import SearchRequest
from app.services.search_service import SearchService
from app.services.query_analysis_service import query_analysis_service


logger = logging.getLogger(__name__)


class RetrievalService:
    """
    Hybrid Retrieval cho Tay Son GraphRAG.

    Bao gồm:
    1. Query Analysis.
    2. Vector Retrieval từ ChromaDB.
    3. Source Mapping:
       ChromaDB document_id
       -> Neo4j DocumentFile
       -> Source thông qua USES_FILE.
    4. Graph Retrieval từ Neo4j.
    5. Relationship Expansion.

    Schema Neo4j mới:
    Person, Event, Battle, Campaign, Location,
    Faction, Policy, Document, Unit, Tactics, Source.

    DocumentFile được sử dụng để liên kết PDF với Source.
    """

    MAX_VECTOR_TOP_K = 10
    MAX_GRAPH_TOP_K = 10
    MAX_NEIGHBORS = 3

    # Các thuộc tính nhận diện thực thể.
    IDENTITY_KEYS = [
        "name",
        "alias",
        "aliases",
        "title",
        "event_name",
        "person_name",
        "location_name",
        "canonical_name",
        "entity",
        "entity_name",
        "ten",
        "ten_nhan_vat",
        "ten_su_kien",
        "ten_dia_diem",
    ]

    # Không đưa các trường dữ liệu lớn hoặc dữ liệu kỹ thuật
    # vào Graph Context.
    EXCLUDED_KEYS = {
        "embedding",
        "vector",
        "raw_text",
        "raw_content",
        "content",
    }

    # Các trường quan trọng được ưu tiên khi rút gọn properties.
    PRIORITY_PROPERTIES = [
        # Định danh
        "id",
        "event_id",
        "battle_id",
        "campaign_id",
        "location_id",
        "faction_id",
        "policy_id",
        "document_id",
        "unit_id",
        "tactic_id",
        "source_id",

        # Tên
        "name",
        "event_name",
        "title",
        "alias",
        "aliases",

        # Thông tin thời gian
        "birth_year",
        "death_year",
        "start_date",
        "end_date",
        "time",
        "year",
        "period",
        "period_group",

        # Thông tin mô tả
        "role",
        "type",
        "event_type",
        "sub_event_type",
        "description",
        "result",
        "significance",

        # Thông tin địa điểm và nguồn
        "location",
        "now_location",
        "source_id",
        "source_ids",
        "source_type",
    ]

    GENERIC_TERMS = [
        "quân",
        "đại",
        "phá",
        "trận",
        "vua",
        "năm",
        "nhà",
    ]

    def __init__(self):
        self.search_service = SearchService()
        self.query_analysis_service = query_analysis_service

    # =====================================================
    # 1. VECTOR RETRIEVAL
    # =====================================================

    def retrieve_vectors(
        self,
        query: str,
        top_k: int = 5,
    ) -> List[Dict[str, Any]]:
        """
        Truy xuất các chunks liên quan từ ChromaDB.
        """

        top_k = max(
            1,
            min(top_k, self.MAX_VECTOR_TOP_K),
        )

        request = SearchRequest(
            query=query,
            top_k=top_k,
        )

        response = self.search_service.search(request)

        results = []

        for item in response.results:

            if hasattr(item, "model_dump"):
                results.append(item.model_dump())

            elif isinstance(item, dict):
                results.append(item)

        return results

    # =====================================================
    # 2. SOURCE MAPPING
    # =====================================================

    def attach_sources_to_vectors(
        self,
        vector_results: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """
        Map vector chunks to the Source catalog.

        The current CSV schema stores source_id directly in
        Sources_Catalog.csv and Chroma chunk metadata. Resolve that
        stable ID first. Keep the older DocumentFile/USES_FILE path
        only as a compatibility fallback for previously indexed data.
        """

        if not vector_results:
            return vector_results

        def normalize_ids(value):
            if value is None:
                return []
            if isinstance(value, (list, tuple, set)):
                raw_values = value
            else:
                raw_values = str(value).replace(",", ";").split(";")
            return list(dict.fromkeys(
                str(item).strip()
                for item in raw_values
                if item is not None and str(item).strip()
            ))

        source_ids = list(dict.fromkeys(
            source_id
            for item in vector_results
            for source_id in normalize_ids(item.get("source_id"))
        ))
        document_ids = list(dict.fromkeys(
            str(item.get("document_id")).strip()
            for item in vector_results
            if item.get("document_id") is not None
            and str(item.get("document_id")).strip()
        ))

        if not source_ids and not document_ids:
            for item in vector_results:
                item["sources"] = []
            return vector_results

        driver = neo4j_connection.get_driver()
        source_mapping = {}
        document_mapping = {}

        with driver.session(database=settings.NEO4J_DATABASE) as session:
            if source_ids:
                source_query = """
                UNWIND $source_ids AS source_id
                OPTIONAL MATCH (s:Source)
                WHERE coalesce(s.source_id, s.id) = source_id
                RETURN
                    source_id,
                    collect(
                        DISTINCT CASE
                            WHEN s IS NULL THEN null
                            ELSE properties(s)
                        END
                    ) AS sources
                """
                for record in session.run(source_query, source_ids=source_ids):
                    source_mapping[str(record["source_id"])] = [
                        source for source in (record["sources"] or [])
                        if source is not None
                    ]

            if document_ids:
                document_query = """
                UNWIND $document_ids AS document_id
                OPTIONAL MATCH (df:DocumentFile {document_id: document_id})
                OPTIONAL MATCH (linked:Source)-[:USES_FILE]->(df)
                OPTIONAL MATCH (direct:Source {document_id: document_id})
                // Exact catalog-to-file matching only: never fuzzy-match titles.
                OPTIONAL MATCH (catalog:Source)
                WHERE df IS NOT NULL AND (
                    coalesce(catalog.file, catalog.filename, catalog.document_name) = df.filename
                    OR catalog.link = df.filename
                    OR (catalog.link IS NOT NULL AND catalog.link ENDS WITH df.filename)
                )
                RETURN
                    document_id,
                    collect(DISTINCT CASE WHEN linked IS NULL THEN null ELSE properties(linked) END) +
                    collect(DISTINCT CASE WHEN direct IS NULL THEN null ELSE properties(direct) END) +
                    collect(DISTINCT CASE WHEN catalog IS NULL THEN null ELSE properties(catalog) END) AS sources
                """
                for record in session.run(
                    document_query,
                    document_ids=document_ids
                ):
                    document_mapping[str(record["document_id"])] = [
                        source for source in (record["sources"] or [])
                        if source is not None
                    ]

        for item in vector_results:
            resolved = []
            for source_id in normalize_ids(item.get("source_id")):
                resolved.extend(source_mapping.get(source_id, []))

            if not resolved:
                document_id = item.get("document_id")
                if document_id is not None:
                    resolved.extend(
                        document_mapping.get(str(document_id).strip(), [])
                    )

            # Deduplicate sources by stable source_id/id, without
            # discarding distinct catalog entries that lack an ID.
            unique = {}
            for source in resolved:
                key = (
                    source.get("source_id")
                    or source.get("id")
                    or repr(sorted(source.items()))
                )
                unique[str(key)] = source

            item["sources"] = list(unique.values())

        return vector_results

    # =====================================================
    # 3. DATA NORMALIZATION
    # =====================================================

    def _to_json_safe(
        self,
        value: Any,
    ) -> Any:
        """
        Chuyển dữ liệu Neo4j về kiểu dữ liệu JSON-compatible.
        """

        if value is None:
            return None

        if isinstance(value, (str, int, float, bool)):
            return value

        if isinstance(value, list):
            return [
                self._to_json_safe(item)
                for item in value
            ]

        if isinstance(value, tuple):
            return [
                self._to_json_safe(item)
                for item in value
            ]

        if isinstance(value, dict):
            return {
                str(key): self._to_json_safe(item)
                for key, item in value.items()
            }

        return str(value)

    def _compact_properties(
        self,
        properties: Dict[str, Any],
        max_properties: int = 15,
    ) -> Dict[str, Any]:
        """
        Rút gọn properties để tránh đưa quá nhiều dữ liệu
        vào Graph Context.

        Các trường định danh, tên, thời gian và mô tả
        được ưu tiên.
        """

        if not properties:
            return {}

        ordered_keys = []

        for key in self.PRIORITY_PROPERTIES:

            if key in properties and key not in ordered_keys:
                ordered_keys.append(key)

        for key in properties:

            if key not in ordered_keys:
                ordered_keys.append(key)

        result = {}

        for key in ordered_keys:

            if len(result) >= max_properties:
                break

            if key.lower() in self.EXCLUDED_KEYS:
                continue

            value = self._to_json_safe(properties[key])

            if isinstance(value, str) and len(value) > 500:
                value = value[:500] + "..."

            result[key] = value

        return result

    # =====================================================
    # 4. GRAPH RETRIEVAL
    # =====================================================

    def retrieve_graph(
        self,
        keywords: List[str],
        top_k: int = 5,
        max_neighbors: int = 3,
        retrieval_strategy: Optional[Dict[str, bool]] = None,
        intent: str = "general_query",
    ) -> List[Dict[str, Any]]:
        """
        Tìm kiếm các node liên quan trong Neo4j.

        Tìm kiếm trên các thuộc tính của 11 loại node
        thuộc schema mới.

        Chấm điểm:
        - Identity match: trọng số cao.
        - Context match: trọng số thấp hơn.
        - Cụm từ nhiều từ: được ưu tiên hơn từ đơn.

        Relationship Expansion được bật theo retrieval_strategy.
        """

        if not keywords:
            return []

        keywords = [
            str(keyword).strip().lower()
            for keyword in keywords
            if keyword and str(keyword).strip()
        ]

        if not keywords:
            return []

        top_k = max(
            1,
            min(top_k, self.MAX_GRAPH_TOP_K),
        )

        if retrieval_strategy is None:
            retrieval_strategy = {
                "relationship_expansion": False
            }

        expand_relationships = retrieval_strategy.get(
            "relationship_expansion",
            False,
        )

        if expand_relationships:

            max_neighbors = max(
                0,
                min(max_neighbors, self.MAX_NEIGHBORS),
            )

        else:
            max_neighbors = 0

        # -------------------------------------------------
        # BASE QUERY
        # -------------------------------------------------

        base_query = """
        MATCH (n)

        WITH n,

            [
                term IN $keywords
                WHERE any(
                    key IN keys(n)
                    WHERE toLower(key) IN $identity_keys
                    AND toLower(toString(n[key])) CONTAINS term
                )
            ] AS identity_matches,

            [
                term IN $keywords
                WHERE any(
                    key IN keys(n)
                    WHERE NOT toLower(key) IN $identity_keys
                    AND toLower(toString(n[key])) CONTAINS term
                )
            ] AS context_matches

        WITH n,

            [
                term IN identity_matches
                WHERE
                    size(split(term, ' ')) > 1
                    OR NOT any(
                        phrase IN identity_matches
                        WHERE size(split(phrase, ' ')) > 1
                        AND term IN split(phrase, ' ')
                    )
            ] AS identity_effective,

            [
                term IN context_matches
                WHERE
                    size(split(term, ' ')) > 1
                    OR NOT any(
                        phrase IN context_matches
                        WHERE size(split(phrase, ' ')) > 1
                        AND term IN split(phrase, ' ')
                    )
            ] AS context_effective

        WITH n,
            identity_effective,
            context_effective,

            reduce(
                score = 0.0,
                term IN identity_effective |

                score +
                CASE
                    WHEN term = 'quân thanh' THEN 12.0
                    WHEN term = 'quân xiêm' THEN 12.0
                    WHEN size(split(term, ' ')) = 4 THEN 10.0
                    WHEN size(split(term, ' ')) = 3 THEN 8.0
                    WHEN size(split(term, ' ')) = 2 THEN 6.0
                    WHEN term IN $generic_terms THEN 0.2
                    ELSE 1.5
                END
            ) AS identity_score,

            reduce(
                score = 0.0,
                term IN context_effective |

                score +
                CASE
                    WHEN term = 'quân thanh' THEN 3.0
                    WHEN term = 'quân xiêm' THEN 3.0
                    WHEN term CONTAINS ' ' THEN 1.5
                    WHEN term IN $generic_terms THEN 0.1
                    ELSE 0.5
                END
            ) AS context_score

        WITH n,
            identity_effective,
            context_effective,
            identity_score + context_score AS relevance_score

        WHERE relevance_score > 0

        ORDER BY relevance_score DESC

        LIMIT $top_k
        """

        # -------------------------------------------------
        # RELATIONSHIP EXPANSION
        # -------------------------------------------------

        if expand_relationships and max_neighbors > 0:

            relationship_query = """

            OPTIONAL MATCH (n)-[r]-(m)

            WITH n,
                identity_effective,
                context_effective,
                relevance_score,

                collect(
                    DISTINCT CASE
                        WHEN r IS NULL THEN null

                        ELSE {
                            type: type(r),

                            direction:
                                CASE
                                    WHEN startNode(r) = n
                                    THEN 'outgoing'
                                    ELSE 'incoming'
                                END,

                            target: {
                                id: coalesce(
                                    properties(m)['id'],
                                    properties(m)['event_id'],
                                    properties(m)['battle_id'],
                                    properties(m)['campaign_id'],
                                    properties(m)['location_id'],
                                    properties(m)['faction_id'],
                                    properties(m)['policy_id'],
                                    properties(m)['document_id'],
                                    properties(m)['unit_id'],
                                    properties(m)['tactic_id'],
                                    properties(m)['source_id'],
                                    elementId(m)
                                ),

                                labels: labels(m),

                                name: coalesce(
                                    properties(m)['name'],
                                    properties(m)['event_name'],
                                    properties(m)['title'],
                                    properties(m)['entity'],
                                    properties(m)['person_name'],
                                    properties(m)['location_name']
                                ),

                                properties: properties(m)
                            }
                        }
                    END
                ) AS all_relationships

            RETURN
                elementId(n) AS node_id,
                labels(n) AS labels,
                properties(n) AS properties,
                relevance_score AS score,
                identity_effective AS matched_identity_terms,
                context_effective AS matched_context_terms,

                [
                    rel IN all_relationships
                    WHERE rel IS NOT NULL
                ][0..$max_neighbors] AS relationships

            ORDER BY score DESC
            """

        else:

            relationship_query = """

            RETURN
                elementId(n) AS node_id,
                labels(n) AS labels,
                properties(n) AS properties,
                relevance_score AS score,
                identity_effective AS matched_identity_terms,
                context_effective AS matched_context_terms,
                [] AS relationships

            ORDER BY score DESC
            """

        cypher_query = base_query + relationship_query

        driver = neo4j_connection.get_driver()

        if driver is None:
            raise RuntimeError(
                "Neo4j chưa được kết nối."
            )

        with driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            records = session.run(
                cypher_query,
                keywords=keywords,
                identity_keys=self.IDENTITY_KEYS,
                generic_terms=self.GENERIC_TERMS,
                top_k=top_k,
                max_neighbors=max_neighbors,
            )

            results = []

            for record in records:

                relationships = []

                for relationship in record["relationships"] or []:

                    target = relationship.get("target") or {}

                    target_properties = (
                        target.get("properties") or {}
                    )

                    relationships.append({
                        "type": relationship.get("type"),
                        "direction": relationship.get("direction"),

                        "target": {
                            "id": target.get("id"),
                            "labels": target.get("labels") or [],
                            "name": target.get("name"),

                            "properties": self._compact_properties(
                                target_properties
                            ),
                        },
                    })

                matched_terms = (
                    (record["matched_identity_terms"] or [])
                    + (record["matched_context_terms"] or [])
                )

                results.append({
                    "node_id": record["node_id"],
                    "labels": record["labels"],

                    "properties": self._compact_properties(
                        record["properties"]
                    ),

                    "score": round(
                        float(record["score"]),
                        3,
                    ),

                    "matched_terms": matched_terms,
                    "relationships": relationships,
                })

        return results

    # =====================================================
    # 5. MAIN RETRIEVAL
    # =====================================================

    def retrieve(
        self,
        query: str,
        vector_top_k: int = 5,
        graph_top_k: int = 5,
    ) -> Dict[str, Any]:
        """
        Thực hiện Hybrid Retrieval.

        Đầu vào:
            query: câu hỏi người dùng.

        Đầu ra:
            - analysis
            - vector retrieval
            - graph retrieval
            - source mapping
        """

        query = str(query or "").strip()

        if not query:
            raise ValueError(
                "Câu truy vấn không được để trống."
            )

        # 1. Query Analysis
        analysis = self.query_analysis_service.analyze(query)

        normalized_query = (
            analysis.get("normalized_query") or query
        )

        keywords = analysis.get("keywords") or []

        intent = (
            analysis.get("intent") or "general_query"
        )

        retrieval_strategy = (
            analysis.get("retrieval_strategy") or {}
        )

        vector_top_k = max(
            1,
            min(vector_top_k, self.MAX_VECTOR_TOP_K),
        )

        graph_top_k = max(
            1,
            min(graph_top_k, self.MAX_GRAPH_TOP_K),
        )

        # 2. Vector Retrieval. Một kho lỗi không được làm hỏng kết quả
        # hợp lệ từ kho còn lại.
        vector_results = []
        graph_results = []
        retrieval_errors = []
        attempted = 0

        if retrieval_strategy.get("vector_search", True):
            attempted += 1
            try:
                vector_results = self.retrieve_vectors(
                    query=normalized_query,
                    top_k=vector_top_k,
                )
                try:
                    vector_results = self.attach_sources_to_vectors(vector_results)
                except Exception:
                    logger.exception("Source mapping failed; keep retrieved vector chunks")
            except Exception:
                logger.exception("Vector retrieval failed")
                retrieval_errors.append("ChromaDB")

        # 3. Graph Retrieval
        if retrieval_strategy.get("graph_search", True):
            attempted += 1
            try:
                graph_results = self.retrieve_graph(
                    keywords=keywords,
                    top_k=graph_top_k,
                    max_neighbors=self.MAX_NEIGHBORS,
                    retrieval_strategy=retrieval_strategy,
                    intent=intent,
                )
            except Exception:
                logger.exception("Graph retrieval failed")
                retrieval_errors.append("Neo4j")

        if attempted > 0 and len(retrieval_errors) == attempted:
            raise RuntimeError(
                "Không thể truy xuất dữ liệu từ ChromaDB và Neo4j. "
                "Kiểm tra trạng thái hai dịch vụ rồi thử lại."
            )

        # 4. Kết quả
        return {
            "query": query,

            "analysis": {
                "normalized_query": normalized_query,
                "keywords": keywords,
                "intent": intent,
                "retrieval_strategy": retrieval_strategy,
            },

            "keywords": keywords,

            "retrieval": {
                "vector": {
                    "top_k": vector_top_k,
                    "count": len(vector_results),
                    "results": vector_results,
                },

                "graph": {
                    "top_k": graph_top_k,
                    "count": len(graph_results),
                    "results": graph_results,
                },
            },
        }


# =========================================================
# SINGLETON
# =========================================================

retrieval_service = RetrievalService()
