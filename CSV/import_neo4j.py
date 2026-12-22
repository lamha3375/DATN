from __future__ import annotations

import csv
import os
import re
import sys
import time
from collections import defaultdict
from pathlib import Path
from typing import Dict, List, Tuple

from dotenv import load_dotenv
from neo4j import GraphDatabase


BASE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = BASE_DIR.parent
ENV_PATH = PROJECT_DIR / "backend" / ".env"
CSV_DIR = BASE_DIR

load_dotenv(ENV_PATH)
NEO4J_URI = os.getenv("NEO4J_URI", "bolt://localhost:7687")
NEO4J_USER = os.getenv("NEO4J_USER", os.getenv("NEO4J_USERNAME", "neo4j"))
NEO4J_PASSWORD = os.getenv("NEO4J_PASSWORD")
DATABASE = os.getenv("NEO4J_DATABASE", "datn")
BATCH_SIZE = 500
DELETE_BATCH_SIZE = 10000

# CSV filename -> (Neo4j label, source primary-key column)
NODE_FILES: Dict[str, Tuple[str, str]] = {
    "Sources_Catalog.csv": ("Source", "source_id"),
    "Nodes_Person.csv": ("Person", "id"),
    "Nodes_Event.csv": ("Event", "event_id"),
    "Nodes_Battle.csv": ("Battle", "battle_id"),
    "Nodes_Location.csv": ("Location", "location_id"),
    "Nodes_Faction.csv": ("Faction", "faction_id"),
    "Nodes_Policy.csv": ("Policy", "policy_id"),
    "Nodes_Document.csv": ("Document", "document_id"),
    "Nodes_Unit.csv": ("Unit", "unit_id"),
    "Nodes_Tactics.csv": ("Tactics", "tactic_id"),
    "Nodes_Campaign.csv": ("Campaign", "campaign_id"),
}

REL_FILE = "Relationships.csv"


def read_csv(filename: str) -> List[dict]:
    path = CSV_DIR / filename
    if not path.is_file():
        raise FileNotFoundError(f"Không tìm thấy file bắt buộc: {path}")
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            raise ValueError(f"CSV không có hàng tiêu đề: {filename}")
        headers = [h.strip() if h else "" for h in reader.fieldnames]
        if len(headers) != len(set(headers)):
            raise ValueError(f"CSV có tên cột trùng lặp: {filename}")
        rows = []
        for line_no, raw in enumerate(reader, start=2):
            row = {}
            for old_key, new_key in zip(reader.fieldnames, headers):
                value = raw.get(old_key)
                if value is not None:
                    value = value.strip()
                row[new_key] = value if value not in (None, "") else None
            if any(v is not None for v in row.values()):
                row["_csv_line"] = line_no
                rows.append(row)
    return rows


def batches(items: List[dict], size: int):
    for i in range(0, len(items), size):
        yield items[i:i + size]


def safe_rel_type(value: str) -> str:
    rel_type = (value or "").strip().upper()
    if not re.fullmatch(r"[A-Z][A-Z0-9_]*", rel_type):
        raise ValueError(f"relation_type không hợp lệ: {value!r}. Cần dạng VD: PARTICIPATED_IN")
    return rel_type


def load_and_validate():
    all_nodes = []
    id_to_label = {}
    per_label = {}

    print("\n[1/5] Đọc và kiểm tra 11 file node CSV...")
    for filename, (label, key_col) in NODE_FILES.items():
        rows = read_csv(filename)
        prepared = []
        for row in rows:
            node_id = row.get(key_col)
            if not node_id:
                raise ValueError(
                    f"{filename}, dòng {row.get('_csv_line')}: thiếu khóa '{key_col}'"
                )
            node_id = str(node_id).strip()
            if node_id in id_to_label:
                raise ValueError(
                    f"ID node trùng: {node_id!r} xuất hiện ở {id_to_label[node_id]} và {label}"
                )
            id_to_label[node_id] = label
            props = {k: v for k, v in row.items() if not k.startswith("_") and v is not None}
            # Giữ tất cả cột gốc, đồng thời thêm id chung để liên kết thống nhất.
            props["id"] = node_id
            prepared.append({"id": node_id, "props": props})
        per_label[label] = prepared
        all_nodes.extend(prepared)
        print(f"  {filename}: {len(prepared)} dòng -> :{label}")

    print("\n[2/5] Đọc và kiểm tra Relationships.csv...")
    relationships = read_csv(REL_FILE)
    required = ("edge_id", "source_id", "relation_type", "target_id")
    seen_edges = set()
    grouped = defaultdict(list)

    for row in relationships:
        line = row.get("_csv_line")
        for col in required:
            if not row.get(col):
                raise ValueError(f"{REL_FILE}, dòng {line}: thiếu cột/giá trị '{col}'")
        edge_id = str(row["edge_id"]).strip()
        source_id = str(row["source_id"]).strip()
        target_id = str(row["target_id"]).strip()
        if edge_id in seen_edges:
            raise ValueError(f"{REL_FILE}, dòng {line}: edge_id bị trùng: {edge_id}")
        seen_edges.add(edge_id)
        if source_id not in id_to_label:
            raise ValueError(f"{REL_FILE}, dòng {line}: source_id không tồn tại: {source_id}")
        if target_id not in id_to_label:
            raise ValueError(f"{REL_FILE}, dòng {line}: target_id không tồn tại: {target_id}")
        rel_type = safe_rel_type(str(row["relation_type"]))
        props = {k: v for k, v in row.items() if not k.startswith("_") and v is not None}
        props["edge_id"] = edge_id
        grouped[rel_type].append({
            "edge_id": edge_id,
            "source_id": source_id,
            "target_id": target_id,
            "props": props,
        })

    print(f"  Tổng node hợp lệ: {len(all_nodes)}")
    print(f"  Tổng quan hệ hợp lệ: {len(relationships)}")
    print(f"  Số loại quan hệ: {len(grouped)}")
    print("  Không có ID node trùng, edge_id trùng hoặc endpoint bị thiếu.")
    return per_label, grouped, len(all_nodes), len(relationships)


def clear_entire_graph(session):
    """Xóa graph theo từng batch, tránh một transaction xóa quá lớn."""
    print("\nĐANG XÓA TOÀN BỘ NODE VÀ QUAN HỆ CŨ TRONG DATABASE datn...")
    while True:
        result = session.run(
            f"MATCH (n) WITH n LIMIT {DELETE_BATCH_SIZE} DETACH DELETE n RETURN count(*) AS deleted"
        ).single()
        deleted = result["deleted"] if result else 0
        if deleted == 0:
            break
        print(f"  Đã xóa {deleted} node...")
    remaining = session.run("MATCH (n) RETURN count(n) AS c").single()["c"]
    if remaining != 0:
        raise RuntimeError(f"Xóa graph chưa sạch, còn {remaining} node.")
    print("Đã xóa sạch graph cũ. Các database khác và file ChromaDB không bị tác động.")


def create_constraints(session):
    print("\nTạo uniqueness constraint cho id theo từng label...")
    for label, _ in NODE_FILES.values():
        constraint_name = f"{label.lower()}_id_unique"
        session.run(
            f"CREATE CONSTRAINT {constraint_name} IF NOT EXISTS "
            f"FOR (n:{label}) REQUIRE n.id IS UNIQUE"
        ).consume()


def import_nodes(session, per_label):
    print("\n[3/5] Import nodes...")
    for label, rows in per_label.items():
        query = f"""
        UNWIND $rows AS row
        MERGE (n:{label} {{id: row.id}})
        SET n += row.props
        """
        imported = 0
        for batch in batches(rows, BATCH_SIZE):
            session.run(query, rows=batch).consume()
            imported += len(batch)
        print(f"  :{label}: {imported} node")


def import_relationships(session, grouped):
    print("\n[4/5] Import relationships (giữ edge_id và citation_source)...")
    for rel_type, rows in grouped.items():
        query = f"""
        UNWIND $rows AS row
        MATCH (a {{id: row.source_id}})
        MATCH (b {{id: row.target_id}})
        MERGE (a)-[r:{rel_type} {{edge_id: row.edge_id}}]->(b)
        SET r += row.props
        """
        imported = 0
        for batch in batches(rows, BATCH_SIZE):
            result = session.run(query, rows=batch)
            summary = result.consume()
            imported += len(batch)
        print(f"  :{rel_type}: {imported} quan hệ")


def verify(session, expected_nodes, expected_rels):
    print("\n[5/5] Đối chiếu số liệu sau import...")
    actual_nodes = session.run("MATCH (n) RETURN count(n) AS c").single()["c"]
    actual_rels = session.run("MATCH ()-[r]->() RETURN count(r) AS c").single()["c"]

    print(f"  Node thực tế: {actual_nodes} / {expected_nodes}")
    print(f"  Relationship thực tế: {actual_rels} / {expected_rels}")

    print("\n  Thống kê node theo label:")
    for record in session.run(
        "MATCH (n) UNWIND labels(n) AS label "
        "RETURN label, count(*) AS total ORDER BY label"
    ):
        print(f"    {record['label']}: {record['total']}")

    print("\n  Thống kê quan hệ theo type:")
    for record in session.run(
        "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS total ORDER BY type"
    ):
        print(f"    {record['type']}: {record['total']}")

    missing_id = session.run(
        "MATCH (n) WHERE n.id IS NULL RETURN count(n) AS c"
    ).single()["c"]
    if actual_nodes != expected_nodes or actual_rels != expected_rels or missing_id:
        raise RuntimeError(
            "ĐỐI CHIẾU KHÔNG KHỚP. Không sử dụng graph cho đến khi xử lý xong. "
            f"missing_id={missing_id}"
        )
    print("\nIMPORT THÀNH CÔNG: số node và quan hệ khớp hoàn toàn với CSV.")


def main():
    print("=" * 68)
    print("THAY THẾ GRAPH NEO4J DATABASE: datn")
    print(f"CSV folder : {CSV_DIR}")
    print(f"ENV file   : {ENV_PATH}")
    print(f"Neo4j URI  : {NEO4J_URI}")
    print(f"Database   : {DATABASE}")
    print("=" * 68)

    if not ENV_PATH.is_file():
        raise FileNotFoundError(f"Không tìm thấy .env: {ENV_PATH}")
    if not NEO4J_PASSWORD:
        raise ValueError("Không đọc được NEO4J_PASSWORD từ backend/.env")
    if DATABASE != "datn":
        raise ValueError(
            f"Đang cấu hình database={DATABASE!r}, không phải 'datn'. "
            "Dừng để tránh xóa nhầm database. Kiểm tra NEO4J_DATABASE trong .env."
        )

    # Kiểm tra tất cả file và endpoint TRƯỚC KHI kết nối/xóa database.
    per_label, grouped, expected_nodes, expected_rels = load_and_validate()

    print("\nCẢNH BÁO: thao tác tiếp theo sẽ xóa toàn bộ graph trong database 'datn'.")
    print("Không xóa file CSV, .env, database khác hoặc thư mục ChromaDB.")
    confirm = input("Để xác nhận, nhập đúng: XOA TOAN BO GRAPH DATN : ").strip()
    if confirm != "XOA TOAN BO GRAPH DATN":
        print("Đã hủy. Database chưa bị thay đổi.")
        return

    driver = GraphDatabase.driver(NEO4J_URI, auth=(NEO4J_USER, NEO4J_PASSWORD))
    try:
        driver.verify_connectivity()
        with driver.session(database=DATABASE) as session:
            clear_entire_graph(session)
            create_constraints(session)
            import_nodes(session, per_label)
            import_relationships(session, grouped)
            verify(session, expected_nodes, expected_rels)
    finally:
        driver.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"\nIMPORT THẤT BẠI: {exc}", file=sys.stderr)
        sys.exit(1)
