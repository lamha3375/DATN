
import re
from typing import Any, Dict, List, Set


class QueryAnalysisService:
    """
    Phân tích câu hỏi cho hệ thống Tay Son GraphRAG.

    Nhiệm vụ:
    - Chuẩn hóa câu hỏi tiếng Việt.
    - Tách token và trích xuất từ khóa.
    - Phân loại ý định truy vấn.
    - Xác định chiến lược Vector Search và Graph Search.
    - Quyết định có mở rộng quan hệ trong Knowledge Graph hay không.
    """

    # =====================================================
    # STOPWORDS
    # =====================================================

    STOPWORDS: Set[str] = {
        "là", "của", "và", "có", "những", "ai", "nào",
        "thế", "bao", "nhiêu", "gì", "đâu", "sao", "chứ",
        "nhỉ", "ạ", "vậy", "hả", "kia", "này", "đấy",
        "đó", "nhé", "nha", "cho", "biết", "hãy", "kể",
        "về", "nói", "hỏi", "xin", "hướng", "dẫn", "tìm",
        "kiếm", "xem", "liệt", "kê", "mô", "tả", "giúp",
        "thử", "làm", "đọc", "so", "sánh", "phân", "tích",
        "định", "nghĩa", "trình", "bày", "tóm", "tắt",
        "tra", "cứu", "giải", "thích", "gồm", "trong",
        "ngoài", "trên", "dưới", "từ", "đến", "đang",
        "đã", "sẽ", "được", "bị", "với", "để", "như",
        "thì", "mà", "hoặc", "hay", "nhưng", "cũng",
        "đều", "rồi", "vẫn", "còn", "lại", "chỉ", "ngay",
        "luôn", "từng", "vừa", "mới", "sắp", "tới", "cả",
        "hết", "nữa", "rất", "khi", "lúc", "buổi",
        "ôi", "chao", "à", "ừm", "ờ"
    }

    # =====================================================
    # CHARACTER QUERY
    # =====================================================

    CHARACTER_KEYWORDS = {
        "là ai",
        "tiểu sử",
        "thân thế",
        "quê quán",
        "sinh ra",
        "năm sinh",
        "năm mất",
        "mất năm",
        "sinh năm",
        "qua đời",
        "nhân vật",
        "cuộc đời",
        "sự nghiệp",
        "hành trạng",
        "thân phận",
        "gia thế",
        "xuất thân",
        "chức vụ",
        "chức tước",
        "con người",
        "hoạt động quân sự",
        "hoạt động chính trị",
        "đóng góp của",
        "vai trò của"
    }

    CHARACTER_TIME_KEYWORDS = {
        "năm sinh",
        "năm mất",
        "sinh năm nào",
        "mất năm nào",
        "sinh khi nào",
        "qua đời khi nào",
        "bao nhiêu tuổi",
        "thọ bao nhiêu tuổi"
    }

    # =====================================================
    # RELATIONSHIP QUERY
    # =====================================================

    RELATIONSHIP_KEYWORDS = {
        "quan hệ",
        "mối quan hệ",
        "liên hệ",
        "có quan hệ gì",
        "có quan hệ như thế nào",
        "là gì của",
        "là con của",
        "là cha của",
        "là mẹ của",
        "là vợ của",
        "là chồng của",
        "là anh của",
        "là em của",
        "là thầy của",
        "là học trò của",
        "quan hệ gia đình",
        "quan hệ huyết thống",
        "con trai",
        "con gái",
        "con nuôi",
        "vợ",
        "chồng",
        "cha",
        "mẹ",
        "bố",
        "anh em",
        "chị em",
        "anh trai",
        "em trai",
        "chị gái",
        "em gái",
        "gia đình",
        "họ hàng",
        "dòng họ",
        "gia phả",
        "huyết thống",
        "nhạc phụ",
        "nhạc mẫu",
        "con rể",
        "con dâu",
        "sư phụ",
        "đệ tử",
        "thân thuộc",
        "hôn nhân"
    }

    # =====================================================
    # BATTLE QUERY
    # =====================================================

    BATTLE_KEYWORDS = {
        "trận đánh",
        "trận chiến",
        "trận",
        "chiến thắng",
        "đại phá",
        "đánh bại",
        "khởi nghĩa",
        "tiến quân",
        "xuất quân",
        "bao vây",
        "tấn công",
        "phản công",
        "phòng thủ",
        "tử trận",
        "bắt sống",
        "đầu hàng",
        "thất thủ",
        "dẹp loạn",
        "bình định",
        "chiến dịch",
        "cuộc chiến",
        "chiến tranh",
        "giao tranh",
        "đụng độ",
        "thủy chiến",
        "hải chiến",
        "bao vây thành",
        "rút quân",
        "nghênh chiến"
    }

    # =====================================================
    # EVENT QUERY
    # =====================================================

    EVENT_KEYWORDS = {
        "sự kiện",
        "lên ngôi",
        "thoái vị",
        "lập quốc",
        "đăng quang",
        "hội nghị",
        "ký kết",
        "hòa ước",
        "sắc phong",
        "cải cách",
        "đảo chính",
        "truất phế",
        "dời đô",
        "bùng nổ",
        "diễn ra",
        "nổ ra",
        "kết thúc",
        "thành lập",
        "ban hành",
        "thiết lập",
        "bãi bỏ",
        "sáp nhập",
        "chia tách",
        "nhường đất",
        "chiếm đóng",
        "đầu hàng",
        "phong vương",
        "phong tước",
        "cầu viện",
        "bang giao",
        "ngoại giao"
    }

    # =====================================================
    # CAMPAIGN QUERY
    # =====================================================

    CAMPAIGN_KEYWORDS = {
        "chiến dịch",
        "cuộc hành quân",
        "hành quân",
        "chiến cuộc",
        "mặt trận",
        "chiến trường",
        "chiến lược quân sự",
        "kế hoạch quân sự"
    }

    # =====================================================
    # POLICY QUERY
    # =====================================================

    POLICY_KEYWORDS = {
        "chính sách",
        "chủ trương",
        "cải cách",
        "thuế khóa",
        "thuế",
        "tiền tệ",
        "đúc tiền",
        "ruộng đất",
        "giáo dục",
        "thi cử",
        "ngoại giao",
        "kinh tế",
        "xã hội",
        "quản lý đất nước",
        "tổ chức chính quyền",
        "quân sự",
        "ban hành chính sách"
    }

    # =====================================================
    # REASONING QUERY
    # =====================================================

    REASONING_KEYWORDS = {
        "vì sao",
        "tại sao",
        "nguyên nhân",
        "lý do",
        "do đâu",
        "vì điều gì",
        "nhân tố",
        "căn nguyên",
        "nguồn gốc",
        "bắt nguồn từ",
        "ảnh hưởng",
        "ý nghĩa",
        "hậu quả",
        "tác động",
        "hệ lụy",
        "đóng góp",
        "vai trò",
        "giá trị",
        "mục đích",
        "giải thích",
        "đánh giá",
        "nhận xét",
        "so sánh",
        "bài học lịch sử",
        "tầm quan trọng",
        "hệ quả"
    }

    # =====================================================
    # TIME AND LOCATION QUERY
    # =====================================================

    TIME_LOCATION_PATTERNS = {
        "năm nào",
        "khi nào",
        "vào lúc nào",
        "thời gian nào",
        "mấy giờ",
        "ở đâu",
        "tại đâu",
        "nơi nào",
        "quốc gia nào",
        "tỉnh nào",
        "nơi diễn ra",
        "địa điểm nào",
        "bao giờ",
        "thời điểm nào",
        "kéo dài bao lâu"
    }

    # =====================================================
    # GENERAL QUERY
    # =====================================================

    GENERAL_PATTERNS = {
        "tổng quan",
        "khái quát",
        "toàn cảnh",
        "những thông tin",
        "các thông tin",
        "lịch sử tây sơn",
        "phong trào tây sơn",
        "thông tin về",
        "bối cảnh lịch sử",
        "lịch sử việt nam"
    }

    # =====================================================
    # NORMALIZATION
    # =====================================================

    def normalize_query(self, query: str) -> str:
        """Chuẩn hóa khoảng trắng và chữ hoa/thường."""

        if not isinstance(query, str) or not query.strip():
            raise ValueError("Query không được để trống.")

        return re.sub(
            r"\s+",
            " ",
            query.strip().lower()
        )

    # =====================================================
    # TOKENIZATION
    # =====================================================

    def tokenize(self, query: str) -> List[str]:
        """Tách token và giữ nguyên dấu tiếng Việt."""

        return re.findall(
            r"\w+",
            query,
            flags=re.UNICODE
        )

    @staticmethod
    def _contains_phrase(
        query: str,
        phrase: str
    ) -> bool:
        """Kiểm tra cụm từ theo ranh giới từ."""

        pattern = (
            r"(?<!\w)"
            + re.escape(phrase)
            + r"(?!\w)"
        )

        return re.search(pattern, query) is not None

    def _matches_any(
        self,
        query: str,
        keywords: Set[str]
    ) -> bool:

        return any(
            self._contains_phrase(query, keyword)
            for keyword in keywords
        )

    # =====================================================
    # KEYWORD EXTRACTION
    # =====================================================

    def extract_keywords(
        self,
        query: str
    ) -> List[str]:
        """
        Trích xuất từ khóa đơn và cụm từ 2-3 token.

        Không ghép cụm qua stopword.
        Không loại bỏ từ vua để tránh mất tên gọi,
        chức danh và thuật ngữ lịch sử.
        """

        query = self.normalize_query(query)
        tokens = self.tokenize(query)

        keywords = []
        seen = set()

        # 1. Cụm từ 3 token và 2 token
        for size in (3, 2):
            for i in range(len(tokens) - size + 1):

                phrase_tokens = tokens[i:i + size]

                if any(
                    token in self.STOPWORDS
                    for token in phrase_tokens
                ):
                    continue

                phrase = " ".join(phrase_tokens)

                if phrase not in seen:
                    keywords.append(phrase)
                    seen.add(phrase)

        # 2. Từ khóa đơn
        for token in tokens:

            if token in self.STOPWORDS:
                continue

            if len(token) <= 1:
                continue

            if token not in seen:
                keywords.append(token)
                seen.add(token)

        return keywords

    # =====================================================
    # INTENT CLASSIFICATION
    # =====================================================

    def classify_intent(
        self,
        query: str
    ) -> str:
        """
        Phân loại ý định truy vấn.

        Ưu tiên các ý định có tính đặc thù cao trước.
        """

        query = self.normalize_query(query)

        # 1. Quan hệ giữa các thực thể
        if self._matches_any(
            query,
            self.RELATIONSHIP_KEYWORDS
        ):
            return "relationship_query"

        # 2. Chính sách lịch sử
        if self._matches_any(
            query,
            self.POLICY_KEYWORDS
        ):
            return "policy_query"

        # 3. Chiến dịch quân sự
        if self._matches_any(
            query,
            self.CAMPAIGN_KEYWORDS
        ):
            return "campaign_query"

        # 4. Trận đánh
        if self._matches_any(
            query,
            self.BATTLE_KEYWORDS
        ):
            return "battle_query"

        # 5. Câu hỏi tiểu sử và nhân vật
        if self._matches_any(
            query,
            self.CHARACTER_KEYWORDS
        ):
            return "character_query"

        # 6. Câu hỏi về thời gian sinh/mất
        if self._matches_any(
            query,
            self.CHARACTER_TIME_KEYWORDS
        ):
            return "character_query"

        # 7. Nguyên nhân, ý nghĩa, tác động
        if self._matches_any(
            query,
            self.REASONING_KEYWORDS
        ):
            return "reasoning_query"

        # 8. Sự kiện lịch sử
        if self._matches_any(
            query,
            self.EVENT_KEYWORDS
        ):
            return "event_query"

        # 9. Thời gian và địa điểm
        if self._matches_any(
            query,
            self.TIME_LOCATION_PATTERNS
        ):
            return "event_query"

        # 10. Câu hỏi tổng quan
        if self._matches_any(
            query,
            self.GENERAL_PATTERNS
        ):
            return "general_query"

        return "general_query"

    # =====================================================
    # RETRIEVAL STRATEGY
    # =====================================================

    def get_strategy(
        self,
        intent: str
    ) -> Dict[str, bool]:
        """
        Xác định chiến lược truy xuất.

        Vector Search:
            Tìm nội dung trong ChromaDB.

        Graph Search:
            Tìm thực thể và quan hệ trong Neo4j.

        Relationship Expansion:
            Mở rộng các thực thể liên quan trong Knowledge Graph.
        """

        expansion_intents = {
            "relationship_query",
            "character_query",
            "event_query",
            "battle_query",
            "campaign_query",
            "policy_query",
            "reasoning_query"
        }

        return {
            "vector_search": True,
            "graph_search": True,
            "relationship_expansion": (
                intent in expansion_intents
            )
        }

    # =====================================================
    # FULL QUERY ANALYSIS
    # =====================================================

    def analyze(
        self,
        query: str
    ) -> Dict[str, Any]:
        """Phân tích toàn bộ câu hỏi."""

        normalized = self.normalize_query(query)

        intent = self.classify_intent(normalized)
        keywords = self.extract_keywords(normalized)

        return {
            "original_query": query.strip(),
            "normalized_query": normalized,
            "tokens": self.tokenize(normalized),
            "keywords": keywords,
            "intent": intent,
            "retrieval_strategy": self.get_strategy(intent)
        }


# =========================================================
# SINGLETON
# =========================================================

query_analysis_service = QueryAnalysisService()
