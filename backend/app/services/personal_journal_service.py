import json
import logging
import re
from typing import Any, Dict, List

from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import ChatGoogleGenerativeAI

from app.core.config import settings

logger = logging.getLogger(__name__)


JOURNAL_PROFILES: Dict[str, Dict[str, Any]] = {
    "scholar": {
        "label": "Thầy đồ nghèo ở trấn Sơn Nam",
        "from_year": 1786,
        "to_year": 1792,
        "places": ["Sơn Nam", "Nam Định", "Hưng Yên", "Thăng Long", "Bắc Hà"],
        "voice": "Trầm tư, có thể liên hệ điển cố; dè dặt trước biến động, quan tâm việc học, chữ viết và trật tự làng xã.",
        "focus": "đời sống trí thức bình dân, chữ Hán và chữ Nôm, khoa cử, làng xã và việc khôi phục sản xuất",
    },
    "craftsman": {
        "label": "Thợ rèn hoặc thợ đóng thuyền ở Quy Nhơn – Phú Xuân",
        "from_year": 1775,
        "to_year": 1799,
        "places": ["Quy Nhơn", "Quy Nhon", "Phú Xuân", "Phu Xuan", "Thị Nại", "Thuận Hóa", "Bình Định"],
        "voice": "Thực tế, câu gọn, quan tâm công việc, vật liệu, giá cả và tin tức truyền về xưởng.",
        "focus": "lao động thủ công, công xưởng, hoạt động quân sự và tác động của chiến dịch đến người thợ",
    },
    "merchant": {
        "label": "Thương nhân đường dài tuyến Hội An – Gia Định",
        "from_year": 1773,
        "to_year": 1801,
        "places": ["Hội An", "Hoi An", "Cửa Đại", "Đà Nẵng", "Quảng Nam", "Gia Định", "Sài Gòn", "Mỹ Tho", "Cù Lao Phố", "Biên Hòa", "Bình Thuận"],
        "voice": "Nhanh nhạy, thực dụng; chú ý chuyến hàng, bến bãi, đường đi và điều cần dè chừng.",
        "focus": "trao đổi hàng hóa, giao thông, an toàn tuyến buôn bán, thuế khóa và quyền kiểm soát địa phương",
    },
    "farmer": {
        "label": "Người phụ nữ giữ ruộng ở Quảng Nam – Bình Thuận",
        "from_year": 1771,
        "to_year": 1802,
        "places": ["Quảng Nam", "Quang Nam", "Bình Thuận", "Binh Thuan", "Quảng Ngãi", "Phú Yên", "Diên Khánh", "Khánh Hòa"],
        "voice": "Mộc mạc, giàu cảm xúc đời thường; nghĩ đến mùa màng, gia đình, người thân và ngày yên ổn.",
        "focus": "sinh kế nông nghiệp, thuế khóa và tuyển lính khi có tư liệu, gia đình và biến động làng xã",
    },
    "religious": {
        "label": "Tu sĩ hoặc người giúp việc nhà thờ ở Đàng Trong – Bắc Hà",
        "from_year": 1771,
        "to_year": 1802,
        "places": ["Đàng Trong", "Dang Trong", "Bắc Hà", "Bac Ha", "Phú Xuân", "Thăng Long", "Kẻ Chợ", "Nghệ An", "Hội An", "Quy Nhơn", "Nam Định", "Gia Định"],
        "voice": "Quan sát tinh tế, thận trọng; phân biệt điều mắt thấy với lời đồn và so sánh tập tục địa phương.",
        "focus": "giao tiếp Đông – Tây, hoạt động truyền giáo, thái độ của chính quyền và quan hệ ngoại giao khi có sử liệu",
    },
}


class PersonalJournalService:
    """Retrieve grounded historical context from Neo4j, then narrate with LangChain."""

    def __init__(self, driver):
        self.driver = driver
        self.llm = ChatGoogleGenerativeAI(
            model=settings.GEMINI_MODEL,
            google_api_key=settings.GEMINI_API_KEY,
            temperature=0.25,
        )
        self.prompt = ChatPromptTemplate.from_messages([
            ("system", """Bạn là người biên soạn nhật ký lịch sử phục vụ học tập.
Chỉ được dùng dữ kiện có trong JSON tư liệu được cung cấp. Không tự tạo sự kiện, con số,
giá cả, tiền công, tên người dân thường, quan hệ gia đình, lời thoại, thời tiết, cảnh vật
hoặc trải nghiệm cá nhân không có căn cứ. Không biến lời đồn thành sự thật.
Người viết là một hình mẫu quần chúng hư cấu; văn bản phải được nhận diện là tái dựng
sáng tạo dựa trên sử liệu, không phải nhật ký nguyên bản hay lời chứng có thật.
Có thể dùng sắc thái từ vựng thế kỷ XVIII khi phù hợp, nhưng không đưa thuật ngữ hoặc
chức danh cụ thể nếu tư liệu không hỗ trợ. Không khẳng định nhân vật chứng kiến trực tiếp
sự kiện ở nơi khác; dùng cách diễn đạt như nghe tin/ghi nhận khi dữ kiện chỉ cho biết sự kiện.
Trả về JSON hợp lệ, không markdown, theo cấu trúc:
{{"entries":[{{"text":"một đoạn nhật ký","event_ids":["EVT_..."]}}]}}
Mỗi đoạn phải gắn ít nhất một event_id có thật trong dữ liệu đầu vào.
Tổng phần text dài 150–250 từ tiếng Việt (tách từ theo khoảng trắng)."""),
            ("human", """Hình mẫu: {profile_label}
Giọng kể: {voice}
Mối quan tâm: {focus}
Mốc năm: {year}
Địa bàn truy vấn: {places}
Dữ liệu Neo4j đã truy xuất (JSON):
{context_json}

Yêu cầu: viết nhật ký ở ngôi thứ nhất, khoảng 150–250 từ. Tạo 3–5 đoạn ngắn.
Mỗi đoạn chỉ chứa nhận định có thể đối chiếu với ít nhất một sự kiện trong dữ liệu.
Không đưa lời dẫn hay kết luận ngoài JSON.
{feedback}"""),
        ])
        self.chain = self.prompt | self.llm | StrOutputParser()

    @staticmethod
    def _clean(value: Any) -> str:
        if value is None:
            return ""
        return str(value).strip()

    @staticmethod
    def _year(value: Any):
        match = re.match(r"^\s*(\d{3,4})", str(value or ""))
        return int(match.group(1)) if match else None

    @staticmethod
    def _json_safe(value: Any):
        if value is None or isinstance(value, (str, int, float, bool)):
            return value
        if isinstance(value, dict):
            return {str(k): PersonalJournalService._json_safe(v) for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [PersonalJournalService._json_safe(v) for v in value]
        return str(value)

    def _retrieve_context(self, profile: Dict[str, Any], year: int) -> List[Dict[str, Any]]:
        query = """
        MATCH (e:Event)
        WITH e,
             toInteger(substring(toString(coalesce(e.start_date, e.startDate, e.date, e.year, '')), 0, 4)) AS event_year
        WHERE event_year IS NOT NULL
          AND event_year >= $from_year
          AND event_year <= $year
          AND event_year <= $to_year

        CALL {
            WITH e
            OPTIONAL MATCH (e)-[rl]-(loc:Location)
            RETURN collect(DISTINCT CASE WHEN loc IS NULL THEN NULL ELSE {
                name: coalesce(loc.name, loc.historical_name, loc.historicalName, loc.modern_name, loc.modernName),
                historical_name: coalesce(loc.historical_name, loc.historicalName),
                modern_name: coalesce(loc.modern_name, loc.modernName),
                relation: type(rl)
            } END) AS linked_locations
        }

        WITH e, event_year,
             [value IN [
                e.location, e.now_location, e.location_name, e.historical_location,
                e.modern_location, e.region, e.province, e.district
             ] WHERE value IS NOT NULL] +
             reduce(acc = [], loc IN linked_locations |
                acc + [loc.name, loc.historical_name, loc.modern_name]
             ) AS place_values,
             linked_locations

        WHERE any(keyword IN $place_keywords
            WHERE any(place IN place_values
                WHERE place IS NOT NULL AND toLower(toString(place)) CONTAINS toLower(keyword)
            )
        )

        CALL {
            WITH e
            OPTIONAL MATCH (e)-[rs]-(src:Source)
            RETURN collect(DISTINCT CASE WHEN src IS NULL THEN NULL ELSE {
                source_id: coalesce(src.source_id, src.id),
                title: coalesce(src.title, src.name, src.source_name),
                author: src.author,
                publication_year: coalesce(src.publication_year, src.year),
                pages: coalesce(src.pages, src.page_number, src.note_page),
                link: coalesce(src.link, src.url, src.reference_url),
                relationship: type(rs)
            } END) AS linked_sources
        }

        CALL {
            WITH e
            OPTIONAL MATCH (e)-[rh]-(hc:HistoricalContext)
            RETURN collect(DISTINCT CASE WHEN hc IS NULL THEN NULL ELSE {
                properties: properties(hc),
                relationship: type(rh)
            } END) AS historical_context
        }

        RETURN
            coalesce(e.event_id, e.id) AS event_id,
            coalesce(e.event_name, e.name) AS event_name,
            toString(coalesce(e.start_date, e.startDate, e.date, e.year)) AS start_date,
            event_year AS year,
            coalesce(e.event_type, e.eventType) AS event_type,
            coalesce(e.sub_event_type, e.subEventType) AS sub_event_type,
            coalesce(e.location, e.now_location, e.location_name) AS location,
            coalesce(e.description, e.rag_text) AS description,
            e.result AS result,
            e.significance AS significance,
            e.verification_status AS verification_status,
            [loc IN linked_locations WHERE loc IS NOT NULL] AS locations,
            [src IN linked_sources WHERE src IS NOT NULL] AS sources,
            [ctx IN historical_context WHERE ctx IS NOT NULL] AS historical_context
        ORDER BY year ASC, start_date ASC, event_id ASC
        LIMIT $limit
        """

        with self.driver.session(database=settings.NEO4J_DATABASE) as session:
            records = session.run(
                query,
                from_year=profile["from_year"],
                to_year=profile["to_year"],
                year=year,
                place_keywords=profile["places"],
                limit=100,
            )
            return [self._json_safe(record.data()) for record in records]

    @staticmethod
    def _parse_json(raw: str) -> Dict[str, Any]:
        candidate = (raw or "").strip()
        if candidate.startswith("```"):
            candidate = candidate.split("\n", 1)[-1]
            if candidate.endswith("```"):
                candidate = candidate[:-3].strip()
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            start, end = candidate.find("{"), candidate.rfind("}")
            if start < 0 or end <= start:
                raise RuntimeError("Mô hình không trả về JSON hợp lệ.")
            parsed = json.loads(candidate[start:end + 1])
        if not isinstance(parsed, dict):
            raise RuntimeError("Cấu trúc nhật ký không hợp lệ.")
        return parsed

    @staticmethod
    def _word_count(entries: List[Dict[str, Any]]) -> int:
        return len(" ".join(entry["text"] for entry in entries).split())

    def generate(self, profile_id: str, year: int) -> Dict[str, Any]:
        profile = JOURNAL_PROFILES.get(profile_id)
        if profile is None:
            raise ValueError("Hình mẫu nhân vật không hợp lệ.")
        if year < profile["from_year"] or year > profile["to_year"]:
            raise ValueError(
                f"Hình mẫu này chỉ hỗ trợ giai đoạn {profile['from_year']}–{profile['to_year']}."
            )

        events = self._retrieve_context(profile, year)
        if not events:
            return {
                "status": "insufficient_context",
                "profile_id": profile_id,
                "profile_label": profile["label"],
                "year": year,
                "word_count": 0,
                "entries": [],
                "message": "Neo4j chưa có sự kiện gắn với địa bàn và khoảng thời gian này. Hệ thống không tự tạo nhật ký khi thiếu căn cứ.",
                "retrieved_event_count": 0,
            }

        event_index = {
            str(event["event_id"]): event
            for event in events
            if event.get("event_id") is not None
        }
        context_json = json.dumps(events, ensure_ascii=False, separators=(",", ":"))
        feedback = ""
        parsed: Dict[str, Any] = {}
        valid_entries: List[Dict[str, Any]] = []

        for attempt in range(2):
            raw = self.chain.invoke({
                "profile_label": profile["label"],
                "voice": profile["voice"],
                "focus": profile["focus"],
                "year": year,
                "places": ", ".join(profile["places"]),
                "context_json": context_json,
                "feedback": feedback,
            })
            parsed = self._parse_json(raw)
            raw_entries = parsed.get("entries", [])
            valid_entries = []
            if isinstance(raw_entries, list):
                for item in raw_entries:
                    if not isinstance(item, dict):
                        continue
                    text = self._clean(item.get("text"))
                    ids = item.get("event_ids") or []
                    if isinstance(ids, str):
                        ids = [ids]
                    ids = list(dict.fromkeys(
                        str(value) for value in ids if str(value) in event_index
                    ))
                    if text and ids:
                        valid_entries.append({"text": text, "event_ids": ids})
            word_count = self._word_count(valid_entries)
            if 150 <= word_count <= 250:
                break
            feedback = (
                f"Bản trước có {word_count} từ. Hãy viết lại toàn bộ trong khoảng "
                "150–250 từ, giữ nguyên nguyên tắc không thêm dữ kiện ngoài tư liệu."
            )

        word_count = self._word_count(valid_entries)
        if not valid_entries:
            raise RuntimeError("Không có đoạn nhật ký nào gắn được với sự kiện Neo4j đã truy xuất.")
        if not 150 <= word_count <= 250:
            raise RuntimeError(
                f"Gemini không tạo được nhật ký đúng độ dài 150–250 từ sau hai lần thử (hiện có {word_count} từ)."
            )

        # Build evidence only from verified IDs returned by Neo4j, never from model-invented sources.
        for entry in valid_entries:
            entry["evidence"] = []
            for event_id in entry["event_ids"]:
                event = event_index[event_id]
                entry["evidence"].append({
                    "event_id": event_id,
                    "event_name": event.get("event_name"),
                    "year": event.get("year"),
                    "location": event.get("location"),
                    "description": event.get("description"),
                    "verification_status": event.get("verification_status"),
                    "sources": event.get("sources") or [],
                    "historical_context": event.get("historical_context") or [],
                })

        return {
            "status": "generated",
            "profile_id": profile_id,
            "profile_label": profile["label"],
            "year": year,
            "word_count": word_count,
            "word_count_valid": 150 <= word_count <= 250,
            "entries": valid_entries,
            "retrieved_event_count": len(events),
            "message": None if 150 <= word_count <= 250 else "Nhật ký đã được tạo nhưng độ dài chưa nằm trong khoảng mục tiêu 150–250 từ.",
        }
