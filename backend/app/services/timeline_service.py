from typing import Any, Dict, List, Optional

from app.core.config import settings


class TimelineService:
    """Truy xuất sự kiện theo thời gian và các thực thể liên quan trong Knowledge Graph."""

    def __init__(self, driver):
        self.driver = driver

    @staticmethod
    def extract_year(start_date: Any) -> Optional[int]:
        if start_date is None:
            return None
        date_text = str(start_date).strip()
        if len(date_text) >= 4 and date_text[:4].isdigit():
            return int(date_text[:4])
        return None

    def get_timeline(
        self,
        start_year: Optional[int] = None,
        end_year: Optional[int] = None,
        keyword: Optional[str] = None,
        limit: int = 500
    ) -> Dict[str, Any]:
        if start_year is not None and end_year is not None and start_year > end_year:
            raise ValueError("Năm bắt đầu không được lớn hơn năm kết thúc.")
        if limit < 1:
            raise ValueError("Limit phải lớn hơn 0.")

        keyword = keyword.strip() if keyword else None

        query = """
        MATCH (e:Event)
        WITH e,
             properties(e) AS props,
             coalesce(e.startDate, e.start_date, e.year) AS raw_start,
             toInteger(substring(toString(coalesce(e.startDate, e.start_date, e.year)), 0, 4)) AS event_year
        WHERE event_year IS NOT NULL
          AND ($start_year IS NULL OR event_year >= $start_year)
          AND ($end_year IS NULL OR event_year <= $end_year)
          AND (
              $keyword IS NULL
              OR any(value IN [
                  e.name, e.period, e.eventType, e.description,
                  e.result, e.significance, e.tags
              ] WHERE value IS NOT NULL
                AND toLower(toString(value)) CONTAINS toLower($keyword))
          )

        OPTIONAL MATCH (e)-[rp]-(p)
        WHERE any(label IN labels(p) WHERE label IN ['Person', 'NhanVat'])
        WITH e, props, raw_start, event_year,
             collect(DISTINCT CASE WHEN p IS NULL THEN null ELSE {
                 id: elementId(p),
                 business_id: coalesce(p.person_id, p.id),
                 name: coalesce(p.name, p.fullName, p.full_name),
                 role: p.role,
                 relation: type(rp)
             } END) AS related_people

        OPTIONAL MATCH (e)-[rl]-(l)
        WHERE any(label IN labels(l) WHERE label IN ['Location', 'DiaDiem'])
        WITH e, props, raw_start, event_year, related_people,
             collect(DISTINCT CASE WHEN l IS NULL THEN null ELSE {
                 id: elementId(l),
                 business_id: coalesce(l.location_id, l.id),
                 name: coalesce(l.name, l.historicalName, l.modernName),
                 relation: type(rl)
             } END) AS related_locations

        RETURN props AS event,
               event_year AS year,
               toString(raw_start) AS start_date,
               elementId(e) AS graph_node_id,
               [person IN related_people WHERE person IS NOT NULL AND person.name IS NOT NULL] AS people,
               [place IN related_locations WHERE place IS NOT NULL AND place.name IS NOT NULL] AS locations
        ORDER BY event_year ASC, start_date ASC
        LIMIT $limit
        """

        with self.driver.session(database=settings.NEO4J_DATABASE) as session:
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
                event["startDate"] = event.get("startDate") or record["start_date"]
                event["graph_node_id"] = record["graph_node_id"]
                event["people"] = record["people"] or []
                event["locations"] = record["locations"] or []
                events.append(event)

        timeline: Dict[int, List[Dict[str, Any]]] = {}
        for event in events:
            timeline.setdefault(event["year"], []).append(event)

        timeline_data = [
            {"year": year, "events": timeline[year]}
            for year in sorted(timeline.keys())
        ]

        return {
            "total": len(events),
            "start_year": start_year,
            "end_year": end_year,
            "data": timeline_data
        }
