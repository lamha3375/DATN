
from typing import Any, Dict, List, Optional

from app.core.config import settings


class TimelineService:
    """Truy xuất sự kiện theo thời gian và thực thể liên quan trong Knowledge Graph."""

    def __init__(self, driver):
        self.driver = driver

    # =====================================================
    # EXTRACT YEAR
    # =====================================================

    @staticmethod
    def extract_year(start_date: Any) -> Optional[int]:

        if start_date is None:
            return None

        date_text = str(start_date).strip()

        if len(date_text) >= 4 and date_text[:4].isdigit():
            return int(date_text[:4])

        return None

    # =====================================================
    # GET TIMELINE
    # =====================================================

    def get_timeline(
        self,
        start_year: Optional[int] = None,
        end_year: Optional[int] = None,
        keyword: Optional[str] = None,
        limit: int = 500
    ) -> Dict[str, Any]:

        if (
            start_year is not None
            and end_year is not None
            and start_year > end_year
        ):
            raise ValueError(
                "Năm bắt đầu không được lớn hơn năm kết thúc."
            )

        if limit < 1:
            raise ValueError("Limit phải lớn hơn 0.")

        limit = min(int(limit), 2000)

        keyword = keyword.strip() if keyword else None

        query = """
        MATCH (e:Event)

        WITH e,
             properties(e) AS props,
             e.start_date AS raw_start,
             toInteger(
                 substring(toString(e.start_date), 0, 4)
             ) AS event_year

        WHERE event_year IS NOT NULL

          AND (
              $start_year IS NULL
              OR event_year >= $start_year
          )

          AND (
              $end_year IS NULL
              OR event_year <= $end_year
          )

          AND (
              $keyword IS NULL

              OR toLower(coalesce(e.event_id, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.event_name, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.event_type, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.sub_event_type, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.period_group, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.description, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.result, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.significance, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.location, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.now_location, ''))
                    CONTAINS toLower($keyword)

              OR toLower(coalesce(e.rag_text, ''))
                    CONTAINS toLower($keyword)
          )

        // =================================================
        // RELATED PEOPLE
        // =================================================

        CALL {
            WITH e

            OPTIONAL MATCH (e)-[rp]-(p:Person)

            RETURN collect(
                DISTINCT CASE
                    WHEN p IS NULL THEN null
                    ELSE {
                        id: coalesce(p.id, p.person_id),
                        graph_node_id: elementId(p),
                        business_id: coalesce(p.id, p.person_id),
                        name: coalesce(
                            p.name,
                            p.full_name,
                            p.fullName
                        ),
                        role: p.role,
                        relation: type(rp)
                    }
                END
            ) AS related_people
        }

        // =================================================
        // RELATED LOCATIONS
        // =================================================

        CALL {
            WITH e

            OPTIONAL MATCH (e)-[rl]-(l:Location)

            RETURN collect(
                DISTINCT CASE
                    WHEN l IS NULL THEN null
                    ELSE {
                        id: elementId(l),
                        business_id: l.location_id,
                        name: coalesce(
                            l.name,
                            l.historical_name,
                            l.modern_name
                        ),
                        relation: type(rl)
                    }
                END
            ) AS related_locations
        }

        // =================================================
        // RELATED SOURCES
        // =================================================

        CALL {
            WITH e

            OPTIONAL MATCH (e)-[rs]-(s:Source)

            RETURN collect(
                DISTINCT CASE
                    WHEN s IS NULL THEN null
                    ELSE {
                        id: elementId(s),
                        source: properties(s),
                        relationship: type(rs)
                    }
                END
            ) AS related_sources
        }

        // =================================================
        // FINAL RESULT
        // =================================================

        RETURN
            props AS event,
            event_year AS year,
            toString(raw_start) AS start_date,
            elementId(e) AS graph_node_id,

            [
                person IN related_people
                WHERE person IS NOT NULL
                  AND person.name IS NOT NULL
            ] AS people,

            [
                place IN related_locations
                WHERE place IS NOT NULL
                  AND place.name IS NOT NULL
            ] AS locations,

            [
                src IN related_sources
                WHERE src IS NOT NULL
            ] AS sources

        ORDER BY
            year ASC,
            start_date ASC

        LIMIT $limit
        """

        with self.driver.session(
            database=settings.NEO4J_DATABASE
        ) as session:

            result = session.run(
                query,
                start_year=start_year,
                end_year=end_year,
                keyword=keyword,
                limit=limit
            )

            events = []

            for record in result:

                event = dict(record["event"] or {})

                event["year"] = record["year"]
                event["start_date"] = record["start_date"]
                event["graph_node_id"] = record["graph_node_id"]

                event["people"] = record["people"] or []
                event["locations"] = record["locations"] or []
                event["sources"] = record["sources"] or []

                events.append(event)

        # =================================================
        # GROUP EVENTS BY YEAR
        # =================================================

        timeline: Dict[int, List[Dict[str, Any]]] = {}

        for event in events:

            year = event.get("year")

            if year is None:
                continue

            timeline.setdefault(year, []).append(event)

        timeline_data = [
            {
                "year": year,
                "events": timeline[year]
            }
            for year in sorted(timeline.keys())
        ]

        return {
            "total": len(events),
            "start_year": start_year,
            "end_year": end_year,
            "data": timeline_data
        }
