from typing import Optional
from app.core.config import settings

class CharacterService:
    def __init__(self, driver):
        self.driver = driver
    # Lấy danh sách nhân vật, hỗ trợ tìm kiếm
    def get_all_characters(
        self,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None
    ):
        skip = max(0, int(skip))
        limit = max(1, min(int(limit), 200))
        keyword = keyword.strip() if keyword else None
        where_clause = """
        WHERE $keyword IS NULL
           OR toLower(coalesce(c.name, '')) CONTAINS toLower($keyword)
           OR toLower(coalesce(c.alias, '')) CONTAINS toLower($keyword)
           OR toString(c.birth_year) CONTAINS $keyword
           OR toString(c.death_year) CONTAINS $keyword
        """
        count_query = f"""
        MATCH (c:Person)
        {where_clause}
        RETURN count(DISTINCT c) AS total
        """
        data_query = f"""
        MATCH (c:Person)
        {where_clause}
        OPTIONAL MATCH (c)-[:THUOC_VE_PHE_PHAI]-(f:Faction)

        WITH c, collect(
            DISTINCT coalesce(f.name, f.faction_name, f.faction_id)
        ) AS factions

        RETURN properties(c) AS character, factions
        ORDER BY toLower(coalesce(c.name, '')) ASC
        SKIP $skip
        LIMIT $limit
        """
        with self.driver.session(database=settings.NEO4J_DATABASE) as session:
            # Đếm tổng số nhân vật để trả về thông tin phân trang.
            total_record = session.run(
                count_query,
                keyword=keyword
            ).single()
            total = total_record["total"] if total_record else 0
            result = session.run(
                data_query,
                keyword=keyword,
                skip=skip,
                limit=limit
            )
            characters = []
            for record in result:
                character = dict(record["character"] or {})
                character["factions"] = record["factions"] or []
                characters.append(character)
        return {
            "total": total,
            "skip": skip,
            "limit": limit,
            "data": characters
        }

    # Lấy thông tin chi tiết của một nhân vật theo ID.
    def get_character_by_id(self, character_id: str):
        if not character_id:
            return None
        query = """
        MATCH (c:Person {id: $character_id})
        OPTIONAL MATCH (c)-[:THUOC_VE_PHE_PHAI]-(f:Faction)
        WITH c, collect(
            DISTINCT coalesce(f.name, f.faction_name, f.faction_id)
        ) AS factions
        RETURN properties(c) AS character, factions
        LIMIT 1
        """
        with self.driver.session(database=settings.NEO4J_DATABASE) as session:
            record = session.run(
                query,
                character_id=character_id.strip()
            ).single()
            if record is None:
                return None
            character = dict(record["character"] or {})
            character["factions"] = record["factions"] or []
            return character