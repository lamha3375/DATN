
from typing import Dict, Optional
import random

from app.core.config import settings


# =========================================================
# NODE LABELS - 11 LOẠI NODE THEO CSV MỚI
# =========================================================

NODE_LABELS = {
    "Person": "Nhân vật",
    "Event": "Sự kiện",
    "Battle": "Trận đánh",
    "Campaign": "Chiến dịch",
    "Location": "Địa điểm",
    "Faction": "Phe phái",
    "Policy": "Chính sách",
    "Document": "Văn kiện",
    "Unit": "Đơn vị",
    "Tactics": "Chiến thuật",
    "Source": "Nguồn tư liệu",
}

ENTITY_TYPE_MAP = {
    value: key for key, value in NODE_LABELS.items()
}

# Accept schema names used by the workbook and frontend filters,
# then normalize them to the canonical Neo4j labels above.
ENTITY_TYPE_MAP.update({
    "NhanVat": "Person",
    "Nhân vật": "Person",
    "SuKien": "Event",
    "Sự kiện": "Event",
    "TranDanh": "Battle",
    "Trận đánh": "Battle",
    "ChienDich": "Campaign",
    "Chiến dịch": "Campaign",
    "DiaDiem": "Location",
    "Địa điểm": "Location",
    "TheLuc": "Faction",
    "Thế lực": "Faction",
    "Phe phái": "Faction",
    "ChinhSach": "Policy",
    "Chính sách": "Policy",
    "VanKien": "Document",
    "Văn kiện": "Document",
    "DonVi": "Unit",
    "Đơn vị": "Unit",
    "ChienThuat": "Tactics",
    "Chiến thuật": "Tactics",
    "NguonTaiLieu": "Source",
    "Tư liệu": "Source",
    "Nguồn tư liệu": "Source",
})


# =========================================================
# ID FIELD MAPPING
# =========================================================

NODE_ID_FIELDS = {
    "Person": ("id", "person_id"),
    "Event": ("event_id", "id"),
    "Battle": ("battle_id", "id"),
    "Campaign": ("campaign_id", "id"),
    "Location": ("location_id", "id"),
    "Faction": ("faction_id", "id"),
    "Policy": ("policy_id", "id"),
    "Document": ("document_id", "id"),
    "Unit": ("unit_id", "id"),
    "Tactics": ("tactic_id", "id"),
    "Source": ("source_id", "id"),
}


# =========================================================
# RELATIONSHIP LABELS - 21 LOẠI THEO CSV MỚI
# =========================================================

RELATIONSHIP_LABELS = {
    "SOURCED_FROM": "Trích dẫn nguồn",
    "PARTICIPATED_IN": "Tham gia",
    "BELONGS_TO": "Thuộc về",
    "OCCURRED_AT": "Diễn ra tại",
    "COMMANDS": "Chỉ huy",
    "PARENT_OF": "Cha/mẹ của",
    "DEFEATED": "Đánh bại",
    "SIBLING_OF": "Anh chị em của",
    "PART_OF_CAMPAIGN": "Thuộc chiến dịch",
    "SERVES": "Phụng sự",
    "SPOUSE_OF": "Vợ/chồng của",
    "UNCLE_OF": "Chú/bác/cậu của",
    "FATHER_IN_LAW_OF": "Cha vợ/cha chồng của",
    "ALLIED_WITH": "Liên minh với",
    "ISSUED": "Ban hành",
    "KILLED": "Tiêu diệt",
    "HALF_SIBLING_OF": "Anh chị em cùng cha/mẹ",
    "GRANDPARENT_OF": "Ông/bà của",
    "SIBLING_IN_LAW_OF": "Anh/chị/em bên vợ hoặc chồng của",
    "SON_IN_LAW_OF": "Con rể của",
    "ADVISED": "Tham mưu",
    "APPOINTED_TO": "Bổ nhiệm",
}


# =========================================================
# GRAPH SERVICE
# =========================================================

class GraphService:

    MAX_GRAPH_LIMIT = 500
    MAX_SEARCH_LIMIT = 100
    MAX_NEIGHBOR_LIMIT = 100

    ALLOWED_TYPES = set(NODE_LABELS.keys())

    def __init__(self, driver):
        self.driver = driver

    # =====================================================
    # HELPERS
    # =====================================================

    @staticmethod
    def _empty_graph():
        return {
            "total_nodes": 0,
            "total_edges": 0,
            "nodes": [],
            "edges": [],
        }

    @staticmethod
    def _normalize_keyword(keyword: Optional[str]):
        if keyword is None:
            return None

        keyword = str(keyword).strip()
        return keyword or None

    @staticmethod
    def _get_business_id(properties: Dict):
        for field in (
            "id",
            "person_id",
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
        ):
            value = properties.get(field)

            if value is not None and str(value).strip():
                return str(value).strip()

        return None

    @staticmethod
    def display_relationship_type(rel_type: str):
        if not rel_type:
            return "Quan hệ"

        return RELATIONSHIP_LABELS.get(
            rel_type,
            rel_type.replace("_", " ").capitalize()
        )

    @staticmethod
    def _serialize_node(node):
        if node is None:
            return None

        properties = dict(node)
        labels = list(node.labels)

        display_labels = [
            NODE_LABELS.get(label, label)
            for label in labels
        ]

        return {
            "id": node.element_id,
            "business_id": GraphService._get_business_id(
                properties
            ),
            "labels": labels,
            "display_labels": display_labels,
            "properties": properties,
        }

    @staticmethod
    def _serialize_relationship(relationship):
        if relationship is None:
            return None

        properties = dict(relationship)
        rel_type = relationship.type

        return {
            "id": relationship.element_id,
            "business_id": properties.get("edge_id"),
            "source": relationship.start_node.element_id,
            "target": relationship.end_node.element_id,
            "type": rel_type,
            "display_type": GraphService.display_relationship_type(
                rel_type
            ),
            "properties": properties,
        }

    # =====================================================
    # DATABASE COUNTS
    # =====================================================

    def get_database_statistics(self):
        query = """
        MATCH (n)
        UNWIND labels(n) AS label
        WITH label, count(*) AS total
        RETURN collect({
            label: label,
            total: total
        }) AS node_counts
        """

        relationship_query = """
        MATCH ()-[r]->()
        RETURN type(r) AS relationship_type,
               count(r) AS total
        ORDER BY relationship_type
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            node_record = session.run(query).single()

            relationship_records = list(
                session.run(relationship_query)
            )

            total_nodes = session.run(
                "MATCH (n) RETURN count(n) AS total"
            ).single()["total"]

            total_edges = session.run(
                "MATCH ()-[r]->() RETURN count(r) AS total"
            ).single()["total"]

        return {
            "total_nodes": total_nodes,
            "total_edges": total_edges,
            "node_counts": (
                node_record["node_counts"] if node_record else []
            ),
            "relationship_counts": [
                {
                    "type": record["relationship_type"],
                    "display_type": self.display_relationship_type(
                        record["relationship_type"]
                    ),
                    "total": record["total"],
                }
                for record in relationship_records
            ],
        }

    # =====================================================
    # GET GRAPH
    # =====================================================

    def get_graph(
        self,
        keyword: Optional[str] = None,
        limit: int = 500
    ):

        keyword = self._normalize_keyword(keyword)

        limit = max(
            1,
            min(int(limit), self.MAX_GRAPH_LIMIT)
        )

        labels = sorted(self.ALLOWED_TYPES)

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            total_nodes = session.run(
                """
                MATCH (n)
                WHERE any(label IN labels(n)
                          WHERE label IN $labels)
                RETURN count(n) AS total
                """,
                labels=labels
            ).single()["total"]

            total_edges = session.run(
                """
                MATCH (a)-[r]->(b)
                WHERE any(label IN labels(a)
                          WHERE label IN $labels)
                  AND any(label IN labels(b)
                          WHERE label IN $labels)
                RETURN count(r) AS total
                """,
                labels=labels
            ).single()["total"]

            # Sample the overview across entity labels so the map is not
            # accidentally filled with only the first imported label.
            per_type_limit = max(1, (limit + len(labels) - 1) // len(labels))

            node_query = """
            MATCH (n)
            WHERE any(label IN labels(n)
                      WHERE label IN $labels)
              AND (
                  $keyword IS NULL
                  OR any(
                      key IN keys(n)
                      WHERE n[key] IS NOT NULL
                      AND toLower(toString(n[key]))
                          CONTAINS toLower($keyword)
                  )
              )
            WITH n, head([label IN labels(n) WHERE label IN $labels]) AS primary_label
            ORDER BY primary_label, elementId(n)
            WITH primary_label, collect(n)[0..$per_type_limit] AS bucket
            UNWIND bucket AS n
            RETURN n
            ORDER BY elementId(n)
            LIMIT $limit
            """

            raw_nodes = [
                record["n"]
                for record in session.run(
                    node_query,
                    labels=labels,
                    keyword=keyword,
                    per_type_limit=per_type_limit,
                    limit=limit
                )
            ]

            if not raw_nodes:
                return {
                    "total_nodes": total_nodes,
                    "total_edges": total_edges,
                    "returned_nodes": 0,
                    "returned_edges": 0,
                    "nodes": [],
                    "edges": [],
                }

            node_ids = [
                node.element_id for node in raw_nodes
            ]

            relationship_query = """
            MATCH (a)-[r]-(b)
            WHERE elementId(a) IN $node_ids
              AND elementId(b) IN $node_ids
            RETURN DISTINCT r
            ORDER BY elementId(r)
            """

            raw_relationships = [
                record["r"]
                for record in session.run(
                    relationship_query,
                    node_ids=node_ids
                )
            ]

        nodes = [
            self._serialize_node(node)
            for node in raw_nodes
        ]

        edges = [
            self._serialize_relationship(rel)
            for rel in raw_relationships
        ]

        return {
            "total_nodes": total_nodes,
            "total_edges": total_edges,
            "returned_nodes": len(nodes),
            "returned_edges": len(edges),
            "nodes": nodes,
            "edges": edges,
        }

    # =====================================================
    # SEARCH ENTITIES
    # =====================================================

    def search_entities(
        self,
        keyword: str,
        entity_type: Optional[str] = None,
        limit: int = 20
    ):

        keyword = self._normalize_keyword(keyword)

        limit = max(
            1,
            min(int(limit), self.MAX_SEARCH_LIMIT)
        )

        if not keyword:
            return {
                "keyword": "",
                "entity_type": entity_type,
                "total": 0,
                "results": [],
            }

        if entity_type:
            entity_type = ENTITY_TYPE_MAP.get(
                entity_type,
                entity_type
            )

            if entity_type not in self.ALLOWED_TYPES:
                return {
                    "keyword": keyword,
                    "entity_type": entity_type,
                    "total": 0,
                    "results": [],
                }

            allowed_labels = [entity_type]

        else:
            allowed_labels = sorted(self.ALLOWED_TYPES)

        query = """
        MATCH (n)
        WHERE any(label IN labels(n)
                  WHERE label IN $labels)
          AND any(
              key IN keys(n)
              WHERE n[key] IS NOT NULL
              AND toLower(toString(n[key]))
                  CONTAINS toLower($keyword)
          )
        WITH n,
             toLower(trim(coalesce(
                 n.name, n.event_name, n.title, n.full_name,
                 n.fullName, n.location_name, ''
             ))) AS canonical_name
        WITH n, canonical_name,
             CASE
                 WHEN canonical_name = toLower($keyword)
                   OR any(alias IN split(toLower(toString(coalesce(n.alias, ''))), ';')
                          WHERE trim(alias) = toLower($keyword))
                   THEN 0
                 WHEN canonical_name STARTS WITH toLower($keyword) THEN 1
                 WHEN canonical_name CONTAINS toLower($keyword) THEN 2
                 ELSE 3
             END AS relevance
        ORDER BY relevance, canonical_name
        RETURN
            elementId(n) AS node_id,
            labels(n) AS labels,
            properties(n) AS properties
        LIMIT $limit
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            records = list(
                session.run(
                    query,
                    labels=allowed_labels,
                    keyword=keyword,
                    limit=limit
                )
            )

        results = []

        for record in records:
            labels = record["labels"] or []
            properties = dict(record["properties"] or {})

            results.append({
                "node_id": record["node_id"],
                "business_id": self._get_business_id(properties),
                "labels": labels,
                "display_labels": [
                    NODE_LABELS.get(label, label)
                    for label in labels
                ],
                "properties": properties,
            })

        return {
            "keyword": keyword,
            "entity_type": entity_type,
            "total": len(results),
            "results": results,
        }

    # =====================================================
    # GET NODE NEIGHBORS
    # =====================================================

    def get_node_neighbors(
        self,
        node_id: str,
        limit: int = 50
    ):

        if not node_id:
            return self._empty_graph()

        limit = max(
            1,
            min(int(limit), self.MAX_NEIGHBOR_LIMIT)
        )

        query = """
        MATCH (center)
        WHERE elementId(center) = $node_id

        OPTIONAL MATCH (center)-[r]-(neighbor)

        WITH center, neighbor, collect(r) AS relationships
        ORDER BY elementId(neighbor)

        WITH center,
             collect({
                 node: neighbor,
                 relationships: relationships
             })[0..$limit] AS items

        RETURN center, items
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            record = session.run(
                query,
                node_id=node_id,
                limit=limit
            ).single()

        if not record or record["center"] is None:
            return self._empty_graph()

        center = record["center"]
        center_data = self._serialize_node(center)

        nodes = [center_data]
        edges = []

        seen_node_ids = {center.element_id}
        seen_edge_ids = set()

        for item in record["items"] or []:
            if not item:
                continue

            neighbor = item.get("node")

            if neighbor is None:
                continue

            if neighbor.element_id not in seen_node_ids:
                nodes.append(self._serialize_node(neighbor))
                seen_node_ids.add(neighbor.element_id)

            for relationship in item.get("relationships") or []:
                if relationship is None:
                    continue

                if relationship.element_id in seen_edge_ids:
                    continue

                edges.append(
                    self._serialize_relationship(relationship)
                )

                seen_edge_ids.add(relationship.element_id)

        return {
            "center": center_data,
            "center_business_id": center_data["business_id"],
            "total_nodes": len(nodes),
            "total_edges": len(edges),
            "nodes": nodes,
            "edges": edges,
        }


    # =====================================================
    # RELATIONSHIP CHALLENGE
    # =====================================================

    def get_relationship_challenge(
        self,
        count: int = 10,
        anchor_id: Optional[str] = None,
    ):
        """Build shuffled questions from direct edges and evidence-based kinship inferences."""

        count = max(1, min(int(count), 30))
        allowed_labels = [
            "Person", "Event", "Location", "Faction", "Battle",
            "Campaign", "Policy", "Document", "Unit", "Tactics",
        ]
        id_fields = [
            "id", "person_id", "event_id", "location_id",
            "faction_id", "battle_id", "campaign_id", "policy_id",
            "document_id", "unit_id", "tactic_id",
        ]

        direct_query = """
        MATCH (source)-[r]->(target)
        WHERE any(label IN labels(source) WHERE label IN $labels)
          AND any(label IN labels(target) WHERE label IN $labels)
          AND type(r) <> 'SOURCED_FROM'
          AND (
              $anchor_id IS NULL
              OR any(key IN keys(source)
                     WHERE key IN $id_fields
                       AND toString(source[key]) = $anchor_id)
              OR any(key IN keys(target)
                     WHERE key IN $id_fields
                       AND toString(target[key]) = $anchor_id)
          )
        RETURN source, target, r
        ORDER BY rand()
        LIMIT $candidate_limit
        """

        inference_query = """
        MATCH (grandparent:Person)-[r1:PARENT_OF]->(parent:Person)
              -[r2:PARENT_OF]->(grandchild:Person)
        WHERE grandparent <> grandchild
          AND (
              $anchor_id IS NULL
              OR any(key IN keys(grandparent)
                     WHERE key IN $id_fields
                       AND toString(grandparent[key]) = $anchor_id)
              OR any(key IN keys(grandchild)
                     WHERE key IN $id_fields
                       AND toString(grandchild[key]) = $anchor_id)
          )
        RETURN grandparent, parent, grandchild, r1, r2
        ORDER BY rand()
        LIMIT $candidate_limit
        """

        inlaw_query = """
        MATCH (a:Person)-[:SPOUSE_OF]-(b:Person)-[:SIBLING_OF]-(c:Person)
        WHERE a <> c
          AND NOT (a)-[]-(c)
          AND (
              $anchor_id IS NULL
              OR any(key IN keys(a)
                     WHERE key IN $id_fields AND toString(a[key]) = $anchor_id)
              OR any(key IN keys(b)
                     WHERE key IN $id_fields AND toString(b[key]) = $anchor_id)
              OR any(key IN keys(c)
                     WHERE key IN $id_fields AND toString(c[key]) = $anchor_id)
          )
        RETURN DISTINCT a, b, c
        ORDER BY rand()
        LIMIT $candidate_limit
        """

        with self.driver.session(database=settings.NEO4J_DATABASE) as session:
            direct_records = list(session.run(
                direct_query,
                labels=allowed_labels,
                id_fields=id_fields,
                anchor_id=anchor_id,
                candidate_limit=5000,
            ))
            inference_records = list(session.run(
                inference_query,
                id_fields=id_fields,
                anchor_id=anchor_id,
                candidate_limit=2000,
            ))
            inlaw_records = list(session.run(
                inlaw_query,
                id_fields=id_fields,
                anchor_id=anchor_id,
                candidate_limit=2000,
            ))
            relation_types = [
                row["relationship_type"]
                for row in session.run(
                    """
                    MATCH ()-[r]->()
                    WHERE type(r) <> 'SOURCED_FROM'
                    RETURN DISTINCT type(r) AS relationship_type
                    ORDER BY relationship_type
                    """
                )
            ]

        direct = []
        for record in direct_records:
            relation = record["r"]
            direct.append({
                "kind": "direct",
                "question_id": "direct-" + str(relation.element_id),
                "source": self._serialize_node(record["source"]),
                "target": self._serialize_node(record["target"]),
                "answer": relation.type,
                "clues": [],
            })

        inferred = []
        for index, record in enumerate(inference_records):
            inferred.append({
                "kind": "inference",
                "question_id": "inference-" + str(index) + "-" + str(record["grandparent"].element_id),
                "source": self._serialize_node(record["grandparent"]),
                "target": self._serialize_node(record["grandchild"]),
                "answer": "GRANDPARENT_OF",
                "clues": [
                    {
                        "source": self._serialize_node(record["grandparent"]),
                        "relationship": "PARENT_OF",
                        "target": self._serialize_node(record["parent"]),
                    },
                    {
                        "source": self._serialize_node(record["parent"]),
                        "relationship": "PARENT_OF",
                        "target": self._serialize_node(record["grandchild"]),
                    },
                ],
            })

        for index, record in enumerate(inlaw_records):
            inferred.append({
                "kind": "inference",
                "question_id": "inlaw-" + str(index) + "-" + str(record["a"].element_id),
                "source": self._serialize_node(record["a"]),
                "target": self._serialize_node(record["c"]),
                "answer": "SIBLING_IN_LAW_OF",
                "clues": [
                    {
                        "source": self._serialize_node(record["a"]),
                        "relationship": "SPOUSE_OF",
                        "target": self._serialize_node(record["b"]),
                    },
                    {
                        "source": self._serialize_node(record["b"]),
                        "relationship": "SIBLING_OF",
                        "target": self._serialize_node(record["c"]),
                    },
                ],
            })

        random.shuffle(direct)
        random.shuffle(inferred)
        questions = []

        # Include one inference item when the database contains a valid
        # two-hop parent chain and the requested set has room for it.
        if inferred and count >= 3:
            questions.append(inferred.pop())

        pool = direct + inferred
        random.shuffle(pool)
        seen = set()
        for item in pool:
            signature = (
                item["source"]["id"],
                item["target"]["id"],
                item["answer"],
            )
            if signature in seen:
                continue
            seen.add(signature)
            questions.append(item)
            if len(questions) >= count:
                break

        random.shuffle(questions)
        available_count = len(questions)
        questions = questions[:count]
        all_types = list(dict.fromkeys(relation_types + ["GRANDPARENT_OF", "SIBLING_IN_LAW_OF"]))
        for question in questions:
            correct = question["answer"]
            distractors = [value for value in all_types if value != correct]
            random.shuffle(distractors)
            options = [correct] + distractors[:3]
            random.shuffle(options)
            question["options"] = [
                {
                    "value": value,
                    "label": self.display_relationship_type(value),
                }
                for value in options
            ]
            question["answer_label"] = self.display_relationship_type(correct)

        return {
            "requested_count": count,
            "available_count": available_count,
            "anchor_id": anchor_id,
            "questions": questions,
        }
