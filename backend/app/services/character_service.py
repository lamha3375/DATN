
from typing import Any, Dict, Optional

from app.core.config import settings


class CharacterService:
    """Truy xuất hồ sơ nhân vật và phe phái từ Neo4j."""

    def __init__(self, driver):
        self.driver = driver

    @staticmethod
    def _clean_keyword(keyword: Optional[str]) -> Optional[str]:
        if keyword is None:
            return None

        keyword = str(keyword).strip()
        return keyword or None

    @staticmethod
    def _character_with_factions(record) -> Dict[str, Any]:
        character = dict(record["character"] or {})

        # Chỉ lấy tên phe phái, không đưa faction_id kỹ thuật lên giao diện.
        factions = record.get("factions") or []
        character["factions"] = [
            faction.strip()
            for faction in factions
            if isinstance(faction, str) and faction.strip()
        ]

        return character

    def get_all_characters(
        self,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None
    ) -> Dict[str, Any]:

        skip = max(0, int(skip))
        limit = max(1, min(int(limit), 200))
        keyword = self._clean_keyword(keyword)

        # Tìm kiếm chính xác theo tên hoặc bí danh.
        # Alias trong Excel có thể gồm nhiều tên, phân tách bằng dấu chấm phẩy.
        where_clause = """
        WHERE
            $keyword IS NULL
            OR toLower(trim(coalesce(c.name, ''))) = $keyword
            OR any(
                alias IN split(toLower(coalesce(c.alias, '')), ';')
                WHERE trim(alias) = $keyword
            )
        """

        count_query = f"""
        MATCH (c:Person)
        {where_clause}
        RETURN count(DISTINCT c) AS total
        """

        data_query = f"""
        MATCH (c:Person)
        {where_clause}

        OPTIONAL MATCH (c)-[rf]-(f:Faction)

        WITH
            c,
            collect(
                DISTINCT CASE
                    WHEN trim(coalesce(f.name, f.faction_name, '')) <> ''
                    THEN trim(coalesce(f.name, f.faction_name))
                    ELSE NULL
                END
            ) AS faction_names

        WITH
            c,
            [name IN faction_names WHERE name IS NOT NULL] AS factions

        RETURN
            properties(c) AS character,
            factions

        ORDER BY toLower(coalesce(c.name, '')) ASC
        SKIP $skip
        LIMIT $limit
        """

        params = {
            "keyword": keyword.lower() if keyword else None,
            "skip": skip,
            "limit": limit
        }

        with self.driver.session(
            database=getattr(settings, "NEO4J_DATABASE", "neo4j")
        ) as session:

            count_result = session.run(
                count_query,
                **params
            ).single()

            total = count_result["total"] if count_result else 0

            records = session.run(
                data_query,
                **params
            )

            data = [
                self._character_with_factions(record)
                for record in records
            ]

        return {
            "total": total,
            "skip": skip,
            "limit": limit,
            "data": data
        }

    def get_character_by_id(
        self,
        character_id: str
    ) -> Optional[Dict[str, Any]]:

        query = """
        MATCH (c:Person {id: $character_id})

        CALL {
            WITH c
            OPTIONAL MATCH (c)-[:BELONGS_TO]-(f:Faction)
            RETURN collect(DISTINCT CASE
                WHEN trim(coalesce(f.name, f.faction_name, '')) <> ''
                THEN trim(coalesce(f.name, f.faction_name))
                ELSE NULL
            END) AS faction_names
        }

        CALL {
            WITH c
            OPTIONAL MATCH (c)-[r]-(e:Event)
            RETURN collect(DISTINCT CASE
                WHEN e IS NULL THEN NULL
                ELSE {
                    event_id: e.event_id,
                    event_name: e.event_name,
                    start_date: e.start_date,
                    relationship: type(r)
                }
            END) AS related_events
        }

        CALL {
            WITH c
            OPTIONAL MATCH (c)-[r]-(p:Person)
            WHERE p <> c
            RETURN collect(DISTINCT CASE
                WHEN p IS NULL THEN NULL
                ELSE {
                    id: coalesce(p.id, p.person_id),
                    name: coalesce(p.name, p.full_name),
                    relationship: type(r),
                    direction: CASE
                        WHEN startNode(r) = c THEN "OUTGOING"
                        ELSE "INCOMING"
                    END
                }
            END) AS relationships
        }

        CALL {
            WITH c
            OPTIONAL MATCH (c)-[re]-(e:Event)-[rs]-(s:Source)
            RETURN collect(DISTINCT CASE
                WHEN s IS NULL THEN NULL
                ELSE {
                    source_id: coalesce(s.source_id, s.id),
                    title: coalesce(s.title, s.name, s.source_name),
                    author: s.author,
                    publication_year: coalesce(s.publication_year, s.year),
                    link: coalesce(s.link, s.url)
                }
            END) AS sources
        }

        RETURN
            properties(c) AS character,
            [name IN faction_names WHERE name IS NOT NULL] AS factions,
            [item IN related_events WHERE item IS NOT NULL] AS related_events,
            [item IN relationships WHERE item IS NOT NULL] AS relationships,
            [item IN sources WHERE item IS NOT NULL] AS sources
        LIMIT 1
        """

        with self.driver.session(
            database=getattr(settings, "NEO4J_DATABASE", "neo4j")
        ) as session:

            record = session.run(
                query,
                character_id=character_id
            ).single()

            if not record:
                return None

            character = dict(record["character"] or {})
            character["factions"] = [
                value for value in (record.get("factions") or [])
                if isinstance(value, str) and value.strip()
            ]
            character["related_events"] = record.get("related_events") or []
            character["relationships"] = record.get("relationships") or []
            character["sources"] = record.get("sources") or []
            return character
