
from typing import Optional

from app.core.config import settings


class EventService:

    def __init__(self, driver):
        self.driver = driver

    # =====================================================
    # EVENT FIELDS - MATCH CSV SCHEMA
    # =====================================================

    EVENT_FIELDS = """
        e.event_id AS event_id,
        e.event_name AS event_name,
        e.start_date AS start_date,
        e.end_date AS end_date,
        e.event_type AS event_type,
        e.sub_event_type AS sub_event_type,
        e.period_group AS period_group,
        e.location AS location,
        e.now_location AS now_location,
        e.description AS description,
        e.result AS result,
        e.significance AS significance,
        e.rag_text AS rag_text,
        e.source_id AS source_id,
        e.verification_status AS verification_status,
        e.scope_status AS scope_status
    """

    # =====================================================
    # GET ALL EVENTS
    # =====================================================

    def get_all_events(
        self,
        skip: int = 0,
        limit: int = 20,
        keyword: Optional[str] = None
    ):

        skip = max(0, int(skip))
        limit = max(1, min(int(limit), 200))

        keyword = keyword.strip() if keyword else None

        query = f"""
        MATCH (e:Event)

        WHERE $keyword IS NULL
           OR toLower(coalesce(e.event_id, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.event_name, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.description, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.significance, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.result, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.event_type, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.sub_event_type, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.period_group, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.location, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.now_location, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.rag_text, ''))
                CONTAINS toLower($keyword)

        OPTIONAL MATCH (e)-[rp]-(p:Person)
        WITH e, collect(DISTINCT CASE
            WHEN p IS NULL THEN NULL
            ELSE {{
                id: coalesce(p.id, p.person_id),
                name: coalesce(p.name, p.full_name, p.fullName),
                relationship: type(rp)
            }}
        END) AS people

        OPTIONAL MATCH (e)-[:SOURCED_FROM]-(s:Source)
        WITH e, people, collect(DISTINCT CASE
            WHEN s IS NULL THEN NULL
            ELSE {{
                source_id: coalesce(s.source_id, s.id),
                title: coalesce(s.title, s.name, s.source_name),
                author: s.author,
                publication_year: coalesce(s.publication_year, s.year),
                link: coalesce(s.link, s.url, s.reference_url),
                pages: coalesce(s.pages, s.page_number, s.note_page)
            }}
        END) AS sources

        RETURN
            {self.EVENT_FIELDS},
            [person IN people WHERE person IS NOT NULL] AS people,
            [source IN sources WHERE source IS NOT NULL] AS sources

        ORDER BY
            e.start_date IS NULL ASC,
            e.start_date ASC,
            e.event_id ASC

        SKIP $skip
        LIMIT $limit
        """

        count_query = """
        MATCH (e:Event)

        WHERE $keyword IS NULL
           OR toLower(coalesce(e.event_id, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.event_name, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.description, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.significance, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.result, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.event_type, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.sub_event_type, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.period_group, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.location, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.now_location, ''))
                CONTAINS toLower($keyword)
           OR toLower(coalesce(e.rag_text, ''))
                CONTAINS toLower($keyword)

        RETURN count(e) AS total
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            total_result = session.run(
                count_query,
                keyword=keyword
            )

            total_record = total_result.single()
            total = total_record["total"] if total_record else 0

            result = session.run(
                query,
                skip=skip,
                limit=limit,
                keyword=keyword
            )

            events = [
                record.data()
                for record in result
            ]

        return {
            "total": total,
            "skip": skip,
            "limit": limit,
            "data": events
        }

    # =====================================================
    # GET EVENT BY ID
    # =====================================================

    def get_event_by_id(self, event_id: str):

        if not event_id:
            return None

        query = f"""
        MATCH (e:Event {{event_id: $event_id}})

        CALL {{
            WITH e
            OPTIONAL MATCH (e)-[r:PARTICIPATED_IN|COMMANDS]-(p:Person)
            RETURN collect(DISTINCT CASE
                WHEN p IS NULL THEN NULL
                ELSE {{ id: coalesce(p.id, p.person_id), name: coalesce(p.name, p.full_name), relationship: type(r) }}
            END) AS related_people
        }}

        CALL {{
            WITH e
            OPTIONAL MATCH (e)-[:SOURCED_FROM]-(s:Source)
            RETURN collect(DISTINCT CASE WHEN s IS NULL THEN NULL ELSE properties(s) END) AS related_sources
        }}

        RETURN
            {self.EVENT_FIELDS},
            [person IN related_people WHERE person IS NOT NULL] AS people,
            [source IN related_sources WHERE source IS NOT NULL] AS sources,
            elementId(e) AS graph_node_id

        LIMIT 1
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            result = session.run(
                query,
                event_id=event_id.strip()
            )

            record = result.single()

            if record is None:
                return None

            return record.data()
