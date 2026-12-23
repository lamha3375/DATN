"""Relationship challenge endpoints backed by the existing Neo4j knowledge graph."""
import random
from fastapi import APIRouter, HTTPException, Query, Request
from app.core.config import settings

router = APIRouter(prefix="/api/relationship-challenge", tags=["Relationship Challenge"])

RELATION_LABELS = {
    "PARENT_OF": "Cha/mẹ – con",
    "SIBLING_OF": "Anh/chị/em ruột",
    "SPOUSE_OF": "Vợ/chồng",
    "COMMANDS": "Chỉ huy",
    "SERVES": "Phục vụ dưới quyền",
    "ALLIED_WITH": "Liên minh",
    "OPPOSED_TO": "Đối địch",
    "SUCCESSOR_OF": "Kế vị",
    "THAM_GIA_SU_KIEN": "Tham gia sự kiện",
    "THAM_GIA": "Tham gia",
    "CHI_HUY_SU_KIEN": "Chỉ huy sự kiện",
    "DIEN_RA_TAI": "Diễn ra tại",
    "TRICH_DAN_TU_NGUON": "Trích dẫn từ nguồn",
    "NGUON_GOC": "Nguồn gốc",
}

def _session(request: Request):
    driver = request.app.state.neo4j_driver
    if driver is None:
        raise HTTPException(status_code=503, detail="Neo4j chưa được kết nối.")
    return driver.session(database=settings.NEO4J_DATABASE)

def _name(node):
    props = dict(node)
    return props.get("name") or props.get("fullName") or props.get("title") or props.get("id") or "Thực thể chưa có tên"

@router.get("/people")
def list_people(request: Request, keyword: str = Query(default="", max_length=120)):
    query = """
    MATCH (n)
    WHERE any(label IN labels(n) WHERE label IN ['Person', 'NhanVat'])
      AND coalesce(n.name, '') <> ''
      AND ($keyword = '' OR toLower(n.name) CONTAINS toLower($keyword)
           OR toLower(coalesce(n.alias, '')) CONTAINS toLower($keyword))
    RETURN elementId(n) AS node_id, n.name AS name, n.alias AS alias,
           labels(n) AS labels
    ORDER BY n.name
    LIMIT 300
    """
    with _session(request) as session:
        rows = session.run(query, keyword=keyword).data()
    return {"total": len(rows), "data": rows}

@router.get("/questions")
def generate_questions(
    request: Request,
    node_id: str = Query(..., min_length=1),
    count: int = Query(default=10, ge=1, le=30),
    mode: str = Query(default="direct", pattern="^(direct|inference|mixed)$"),
):
    direct_query = """
    MATCH (center) WHERE elementId(center) = $node_id
    MATCH (center)-[r]-(neighbor)
    RETURN elementId(neighbor) AS target_id, neighbor.name AS target_name,
           labels(neighbor) AS target_labels, type(r) AS rel_type,
           CASE WHEN startNode(r) = center THEN 'outgoing' ELSE 'incoming' END AS direction
    """
    inference_query = """
    MATCH (a) WHERE elementId(a) = $node_id
    MATCH (a)-[r1]-(b)-[r2]-(c)
    WHERE elementId(c) <> $node_id AND elementId(c) <> elementId(b)
    RETURN DISTINCT b.name AS bridge_name, c.name AS target_name,
           type(r1) AS rel1, type(r2) AS rel2,
           labels(c) AS target_labels
    LIMIT 100
    """
    with _session(request) as session:
        center_record = session.run(
            "MATCH (n) WHERE elementId(n)=$node_id RETURN n.name AS name, labels(n) AS labels",
            node_id=node_id,
        ).single()
        if not center_record:
            raise HTTPException(status_code=404, detail="Không tìm thấy nhân vật trung tâm.")
        direct_rows = session.run(direct_query, node_id=node_id).data()
        inferred_rows = session.run(inference_query, node_id=node_id).data() if mode in ("inference", "mixed") else []

        rel_rows = session.run(
            "MATCH ()-[r]->() RETURN DISTINCT type(r) AS rel_type LIMIT 100"
        ).data()

    questions = []
    if mode in ("direct", "mixed"):
        seen = set()
        for row in direct_rows:
            rel = row["rel_type"]
            key = (row["target_id"], rel, row["direction"])
            if key in seen or not row.get("target_name"):
                continue
            seen.add(key)
            questions.append({
                "kind": "direct",
                "target": row["target_name"],
                "target_labels": row.get("target_labels", []),
                "relation": rel,
                "relation_label": RELATION_LABELS.get(rel, rel.replace("_", " ").lower()),
                "clues": [f"{center_record['name']} có liên kết trực tiếp với {row['target_name']} trong đồ thị tri thức."],
                "source_type": "graph",
                "direction": row["direction"],
            })

    if mode in ("inference", "mixed"):
        for row in inferred_rows:
            pair = {row.get("rel1"), row.get("rel2")}
            # Only emit a derived family relation when both explicit graph edges exist.
            if pair == {"SPOUSE_OF", "SIBLING_OF"} and row.get("target_name") and row.get("bridge_name"):
                questions.append({
                    "kind": "inference",
                    "target": row["target_name"],
                    "relation": "SIBLING_IN_LAW",
                    "relation_label": "Quan hệ anh/chị/em dâu/rể (suy luận)",
                    "clues": [
                        f"{center_record['name']} có quan hệ vợ/chồng với {row['bridge_name']}.",
                        f"{row['bridge_name']} có quan hệ anh/chị/em ruột với {row['target_name']}.",
                        "Hãy suy luận quan hệ gia đình phát sinh từ hai dữ kiện trên."
                    ],
                    "source_type": "inferred",
                    "inference_note": "Đây là quan hệ suy luận. Cách gọi chính xác có thể cần thêm dữ kiện về giới tính và vai vế; không xem là dữ kiện lịch sử độc lập đã được nguồn xác nhận."
                })

    random.shuffle(questions)
    questions = questions[:count]
    if not questions:
        raise HTTPException(
            status_code=404,
            detail="Chưa tìm thấy đủ quan hệ phù hợp cho nhân vật này. Hãy chọn nhân vật khác hoặc chế độ quan hệ trực tiếp."
        )

    all_relations = [r["rel_type"] for r in rel_rows]
    for index, question in enumerate(questions):
        correct = question["relation"]
        distractors = [r for r in all_relations if r != correct]
        random.shuffle(distractors)
        options = [correct] + distractors[:3]
        if question["kind"] == "inference" and correct not in options:
            options[-1] = correct
        random.shuffle(options)
        question["question_id"] = f"RC_{index + 1:03d}"
        question["options"] = [
            {"value": option, "label": (
                question["relation_label"] if option == correct and question["kind"] == "inference"
                else RELATION_LABELS.get(option, option.replace("_", " ").lower())
            )}
            for option in options
        ]
        # For inferred items, keep the derived answer distinct from graph edge labels.
        if question["kind"] == "inference":
            question["options"] = [
                {"value": "SIBLING_IN_LAW", "label": "Quan hệ anh/chị/em dâu/rể (suy luận)"},
                {"value": "SPOUSE_OF", "label": RELATION_LABELS["SPOUSE_OF"]},
                {"value": "SIBLING_OF", "label": RELATION_LABELS["SIBLING_OF"]},
                {"value": "PARENT_OF", "label": RELATION_LABELS["PARENT_OF"]},
            ]
            random.shuffle(question["options"])
    return {
        "center": center_record["name"],
        "requested": count,
        "available": len(questions),
        "mode": mode,
        "data": questions,
    }
