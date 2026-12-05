/* =========================================
   TIMELINE – TÂY SƠN SỬ KÝ
   Single source of truth for loading, filtering and rendering.
========================================= */

const TIMELINE_API_URL = "/api/timeline/";

let allTimelineEvents = [];
let currentTimelineEvents = [];
let selectedTimelineCategory = "all";
let selectedTimelineYear = null;
let eventModal = null;

const $ = id => document.getElementById(id);
const timelineList = $("timelineList");
const timelineLoading = $("timelineLoading");
const timelineError = $("timelineError");
const timelineErrorMessage = $("timelineErrorMessage");
const timelineEmpty = $("timelineEmpty");
const timelineCount = $("timelineCount");
const startYearSelect = $("startYear");
const endYearSelect = $("endYear");
const filterForm = $("timelineFilterForm");
const searchForm = $("timelineSearchForm");
const keywordInput = $("timelineKeyword");
const resetButton = $("resetTimeline");
const retryButton = $("retryTimeline");
const eventModalBody = $("eventModalBody");

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    })[char]);
}

function extractYear(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    const text = String(value).trim();
    const direct = text.match(/^(-?\d{1,4})$/);
    if (direct) return Number(direct[1]);
    const match = text.match(/(?:^|[^0-9])(1[0-9]{3}|20[0-9]{2})(?=$|[^0-9])/);
    return match ? Number(match[1]) : null;
}

function getEventYear(event) {
    const candidates = [
        event?.year, event?.startDate, event?.start_date,
        event?.startYear, event?.start_year, event?.date
    ];
    for (const candidate of candidates) {
        const year = extractYear(candidate);
        if (year !== null) return year;
    }
    return null;
}

function getStartDate(event) {
    return event?.startDate ?? event?.start_date ?? event?.startYear ??
        event?.start_year ?? event?.year ?? event?.date ?? "";
}

function getEndDate(event) {
    return event?.endDate ?? event?.end_date ?? event?.endYear ?? event?.end_year ?? "";
}

function getEventName(event) {
    return event?.name ?? event?.title ?? event?.eventName ?? event?.event_name ?? "Sự kiện lịch sử";
}

function getEventDescription(event) {
    return event?.description ?? event?.rag_text ?? event?.summary ?? "Chưa có mô tả cho sự kiện này.";
}

function getEventType(event) {
    return event?.eventType ?? event?.event_type ?? event?.type ?? "";
}

function getRelatedNames(value) {
    if (!value) return [];
    const values = Array.isArray(value) ? value : [value];
    return values.map(item => {
        if (item && typeof item === "object") return item.name ?? item.title ?? "";
        return String(item);
    }).filter(Boolean);
}

function formatList(value) {
    if (value === null || value === undefined || value === "") return "Chưa có thông tin";
    if (Array.isArray(value)) return getRelatedNames(value).join(", ") || "Chưa có thông tin";
    if (typeof value === "object") return value.name ?? value.title ?? "Chưa có thông tin";
    return String(value);
}

function normalizeEvents(response) {
    if (Array.isArray(response)) return response;
    if (!response || typeof response !== "object") return [];

    const candidates = [response.events, response.items, response.results, response.timeline, response.data];
    for (const candidate of candidates) {
        if (!Array.isArray(candidate)) continue;
        if (candidate.some(item => item && Array.isArray(item.events))) {
            return candidate.flatMap(group =>
                (group.events || []).map(event => ({ ...event, year: event.year ?? group.year }))
            );
        }
        return candidate;
    }

    for (const nested of [response.data, response.result, response.payload]) {
        if (nested && typeof nested === "object") {
            const found = normalizeEvents(nested);
            if (found.length) return found;
        }
    }
    return [];
}

function showLoading() {
    timelineLoading?.classList.remove("d-none");
    timelineError?.classList.add("d-none");
    timelineEmpty?.classList.add("d-none");
    if (timelineList) timelineList.innerHTML = "";
    if (timelineCount) timelineCount.textContent = "Đang tải dữ liệu lịch sử...";
}

function hideLoading() {
    timelineLoading?.classList.add("d-none");
}

function showError(message) {
    hideLoading();
    timelineError?.classList.remove("d-none");
    timelineEmpty?.classList.add("d-none");
    if (timelineErrorMessage) timelineErrorMessage.textContent = message || "Không thể kết nối đến máy chủ.";
    if (timelineList) timelineList.innerHTML = "";
    if (timelineCount) timelineCount.textContent = "Không thể tải dữ liệu.";
    if (timelineList) timelineList.innerHTML = "";
}

function showEmpty() {
    hideLoading();
    timelineEmpty?.classList.remove("d-none");
    timelineError?.classList.add("d-none");
    if (timelineCount) timelineCount.textContent = "Không tìm thấy sự kiện phù hợp.";
    if (timelineList) timelineList.innerHTML = "";
}

async function fetchTimeline() {
    if (window.ApiClient) return await window.ApiClient.get(TIMELINE_API_URL);
    const response = await fetch(`http://127.0.0.1:8000${TIMELINE_API_URL}`, {
        method: "GET", headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`Không thể tải dữ liệu. HTTP ${response.status}`);
    return await response.json();
}

function populateYearOptions(events) {
    if (!startYearSelect || !endYearSelect) return;
    const years = [...new Set(events.map(getEventYear).filter(year => year !== null))]
        .sort((a, b) => a - b);
    const previousStart = startYearSelect.value;
    const previousEnd = endYearSelect.value;

    [startYearSelect, endYearSelect].forEach(select => {
        select.innerHTML = '<option value="">Tất cả</option>';
        years.forEach(year => {
            const option = document.createElement("option");
            option.value = String(year);
            option.textContent = String(year);
            select.appendChild(option);
        });
    });

    if (years.includes(Number(previousStart))) startYearSelect.value = previousStart;
    if (years.includes(Number(previousEnd))) endYearSelect.value = previousEnd;
}

function classifyEvent(event) {
    const raw = [
        getEventType(event), event?.eventType, event?.event_type,
        ...(Array.isArray(event?.tags) ? event.tags : [event?.tags])
    ].filter(Boolean).join(" ").toLocaleLowerCase("vi");

    if (/khởi nghĩa|khoi nghia|nổi dậy|noi day/.test(raw)) return "Khởi nghĩa";
    if (/quân sự|quan su|chiến dịch|chien dich|trận|tran|đánh|danh|quân đội|quan doi/.test(raw)) return "Quân sự";
    if (/ngoại giao|ngoai giao|bang giao|sứ|su than|hiệp ước|hiep uoc/.test(raw)) return "Ngoại giao";
    if (/văn hóa|van hoa|giáo dục|giao duc|văn học|van hoc/.test(raw)) return "Văn hóa";
    if (/chính trị|chinh tri|hành chính|hanh chinh|lên ngôi|len ngoi|thể chế|the che/.test(raw)) return "Chính trị";

    const fallback = `${getEventName(event)} ${getEventDescription(event)}`.toLocaleLowerCase("vi");
    if (/khởi nghĩa|nổi dậy/.test(fallback)) return "Khởi nghĩa";
    if (/trận|chiến dịch|tiến quân|đại phá|đánh bại/.test(fallback)) return "Quân sự";
    return "Khác";
}

function categoryIcon(category) {
    return ({
        "Khởi nghĩa": "bi-flag",
        "Quân sự": "bi-shield-fill",
        "Chính trị": "bi-bank",
        "Ngoại giao": "bi-globe-asia-australia",
        "Văn hóa": "bi-journal-bookmark",
        "Khác": "bi-hourglass-split"
    })[category] || "bi-hourglass-split";
}

function renderTimelineAxis(events) {
    const axis = $("timelineAxis");
    if (!axis) return;
    const years = [...new Set(events.map(getEventYear).filter(year => year !== null))]
        .sort((a, b) => a - b);
    const counts = new Map();
    events.forEach(event => {
        const year = getEventYear(event);
        if (year !== null) counts.set(year, (counts.get(year) || 0) + 1);
    });

    axis.innerHTML = years.length ? years.map(year => {
        const active = selectedTimelineYear === year;
        return `<button type="button" class="timeline-axis-point ${active ? "active" : ""}"
            data-timeline-year="${year}" aria-pressed="${active}"
            aria-label="Xem ${counts.get(year) || 0} sự kiện năm ${year}">
            <span class="timeline-axis-dot"></span><span>${year}</span>
            <small>${counts.get(year) || 0} sự kiện</small></button>`;
    }).join("") : '<p class="timeline-axis-empty">Chưa có mốc thời gian xác định.</p>';
}

function renderEventCard(event, index) {
    const category = classifyEvent(event);
    const people = getRelatedNames(event.people ?? event.characters ?? event.character);
    const places = getRelatedNames(event.locations ?? event.location ?? event.places);
    const date = getStartDate(event);
    const endDate = getEndDate(event);
    const tags = getRelatedNames(event.tags).slice(0, 3);

    const related = [
        ...people.slice(0, 2).map(name => `<span><i class="bi bi-person" aria-hidden="true"></i>${escapeHTML(name)}</span>`),
        ...places.slice(0, 1).map(name => `<span><i class="bi bi-geo-alt" aria-hidden="true"></i>${escapeHTML(name)}</span>`)
    ].join("");

    return `<article class="timeline-event-card" data-category="${escapeHTML(category)}">
        <div class="timeline-card-art" aria-hidden="true">
            <i class="bi ${categoryIcon(category)}"></i>
            <span class="timeline-card-year">${getEventYear(event) ?? "—"}</span>
        </div>
        <div class="timeline-event-content">
            <div class="timeline-event-meta">
                <span class="timeline-event-type">${escapeHTML(category)}</span>
                <span class="timeline-event-date"><i class="bi bi-calendar3" aria-hidden="true"></i>
                    ${escapeHTML(String(date || "Chưa xác định"))}${endDate ? " — " + escapeHTML(String(endDate)) : ""}</span>
            </div>
            <h3 class="timeline-event-title">${escapeHTML(getEventName(event))}</h3>
            <p class="timeline-event-description">${escapeHTML(getEventDescription(event))}</p>
            <div class="timeline-card-related">${related || tags.map(tag => `<span>${escapeHTML(tag)}</span>`).join("") || '<span>Chưa có liên kết thực thể</span>'}</div>
            <div class="timeline-event-footer">
                <span class="timeline-event-location" title="${escapeHTML(places.join(", "))}">
                    <i class="bi bi-geo-alt" aria-hidden="true"></i>${escapeHTML(places[0] || "Chưa xác định địa danh")}
                </span>
                <button type="button" class="timeline-event-detail" data-event-index="${index}">
                    Xem chi tiết <i class="bi bi-arrow-right" aria-hidden="true"></i>
                </button>
            </div>
        </div>
    </article>`;
}

function updateTimelineNavigation() {
    const previous = $("timelinePrev");
    const next = $("timelineNext");
    if (!timelineList || !previous || !next) return;
    const maxScroll = timelineList.scrollWidth - timelineList.clientWidth;
    previous.disabled = timelineList.scrollLeft <= 2;
    next.disabled = maxScroll <= 2 || timelineList.scrollLeft >= maxScroll - 2;
}

function renderTimeline(events) {
    hideLoading();
    timelineError?.classList.add("d-none");
    timelineEmpty?.classList.add("d-none");
    if (!timelineList) return;

    renderTimelineAxis(allTimelineEvents);
    const title = $("timelineSelectedPeriod");
    if (title) title.textContent = selectedTimelineYear
        ? `Những sự kiện năm ${selectedTimelineYear}`
        : "Toàn bộ giai đoạn 1771 – 1802";

    const sorted = [...events].sort((a, b) => {
        const yearDiff = (getEventYear(a) ?? 9999) - (getEventYear(b) ?? 9999);
        return yearDiff || String(getStartDate(a)).localeCompare(String(getStartDate(b)), "vi");
    });
    currentTimelineEvents = sorted;

    if (!sorted.length) {
        showEmpty();
        renderTimelineAxis(allTimelineEvents);
        updateTimelineNavigation();
        return;
    }

    timelineList.innerHTML = sorted.map((event, index) => renderEventCard(event, index)).join("");
    const yearCount = new Set(sorted.map(getEventYear).filter(year => year !== null)).size;
    if (timelineCount) timelineCount.textContent =
        `Hiển thị ${sorted.length} sự kiện thuộc ${yearCount} mốc thời gian.`;
    requestAnimationFrame(updateTimelineNavigation);
}

function applyLocalFilters() {
    const startYear = startYearSelect?.value ? Number(startYearSelect.value) : null;
    const endYear = endYearSelect?.value ? Number(endYearSelect.value) : null;
    const keyword = keywordInput?.value.trim().toLocaleLowerCase("vi") || "";

    if (startYear !== null && endYear !== null && startYear > endYear) {
        showError("Năm bắt đầu không được lớn hơn năm kết thúc.");
        return;
    }

    const filtered = allTimelineEvents.filter(event => {
        const year = getEventYear(event);
        if (startYear !== null && (year === null || year < startYear)) return false;
        if (endYear !== null && (year === null || year > endYear)) return false;
        if (selectedTimelineYear !== null && year !== selectedTimelineYear) return false;
        if (selectedTimelineCategory !== "all" &&
            classifyEvent(event) !== selectedTimelineCategory) return false;

        if (keyword) {
            const people = getRelatedNames(event.people ?? event.characters ?? event.character).join(" ");
            const places = getRelatedNames(event.locations ?? event.location ?? event.places).join(" ");
            const searchable = [
                getEventName(event), getEventDescription(event), getEventType(event),
                event?.period, event?.result, event?.significance,
                formatList(event?.tags), people, places, getStartDate(event)
            ].join(" ").toLocaleLowerCase("vi");
            if (!searchable.includes(keyword)) return false;
        }
        return true;
    });

    renderTimeline(filtered);
}

function openEventDetail(index) {
    const event = currentTimelineEvents[index];
    if (!event || !eventModalBody) return;

    const people = getRelatedNames(event.people ?? event.characters ?? event.character);
    const places = getRelatedNames(event.locations ?? event.location ?? event.places);
    const graphNodeId = event.graph_node_id ?? event.node_id ?? event.id;
    const graphLink = graphNodeId
        ? `<a href="knowledge-graph.html?nodeId=${encodeURIComponent(graphNodeId)}&nodeType=Event">
            <i class="bi bi-diagram-3" aria-hidden="true"></i> Mở trên bản đồ tri thức</a>`
        : "";

    const detail = (heading, value) => `<section class="event-detail-section">
        <h4>${heading}</h4><p>${escapeHTML(value || "Chưa có thông tin trong dữ liệu hiện tại.")}</p></section>`;

    eventModalBody.innerHTML = `
        <div class="event-detail-year">${getEventYear(event) ?? "—"}</div>
        <h2 class="event-detail-title">${escapeHTML(getEventName(event))}</h2>
        <div class="event-detail-meta">
            <span><i class="bi bi-calendar3" aria-hidden="true"></i>
                ${escapeHTML(String(getStartDate(event) || "Chưa xác định"))}
                ${getEndDate(event) ? " — " + escapeHTML(String(getEndDate(event))) : ""}</span>
            <span>${escapeHTML(classifyEvent(event))}</span>
        </div>
        ${detail("BỐI CẢNH VÀ DIỄN BIẾN", getEventDescription(event))}
        ${detail("KẾT QUẢ", event.result ?? event.outcome)}
        ${detail("Ý NGHĨA LỊCH SỬ", event.significance)}
        <section class="event-detail-section"><h4>NHÂN VẬT LIÊN QUAN</h4>
            <div class="event-detail-related-list">${people.length ? people.map(name => `<span><i class="bi bi-person" aria-hidden="true"></i>${escapeHTML(name)}</span>`).join("") : "<span>Chưa có liên kết nhân vật.</span>"}</div>
        </section>
        <section class="event-detail-section"><h4>ĐỊA DANH LIÊN QUAN</h4>
            <div class="event-detail-related-list">${places.length ? places.map(name => `<span><i class="bi bi-geo-alt" aria-hidden="true"></i>${escapeHTML(name)}</span>`).join("") : "<span>Chưa có liên kết địa danh.</span>"}</div>
        </section>
        ${detail("TỪ KHÓA", formatList(event.tags))}
        ${graphLink ? `<div class="event-detail-graph-action">
            <div><strong><i class="bi bi-diagram-3" aria-hidden="true"></i> Tiếp tục khám phá mối liên hệ</strong>
            <p>Xem sự kiện cùng các nhân vật, địa danh và quan hệ được lưu trong Knowledge Graph.</p></div>${graphLink}</div>` :
            '<p class="timeline-no-graph-link">Sự kiện chưa có mã nút đồ thị để mở trực tiếp.</p>'}
    `;

    eventModal?.show();
}

function setCategory(category) {
    selectedTimelineCategory = category;
    $("timelineCategoryFilters")?.querySelectorAll("[data-category]").forEach(button => {
        const active = button.dataset.category === category;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });
}

function resetTimelineFilters() {
    if (startYearSelect) startYearSelect.value = "";
    if (endYearSelect) endYearSelect.value = "";
    if (keywordInput) keywordInput.value = "";
    selectedTimelineYear = null;
    setCategory("all");
    applyLocalFilters();
}

async function loadTimeline() {
    showLoading();
    try {
        const response = await fetchTimeline();
        allTimelineEvents = normalizeEvents(response);
        if (!allTimelineEvents.length) {
            populateYearOptions([]);
            currentTimelineEvents = [];
            renderTimelineAxis([]);
            showEmpty();
            return;
        }
        populateYearOptions(allTimelineEvents);
        selectedTimelineYear = null;
        setCategory("all");
        renderTimeline(allTimelineEvents);
    } catch (error) {
        console.error("[Timeline] Lỗi tải dữ liệu:", error);
        showError(error?.message || "Không thể tải dữ liệu dòng thời gian.");
    }
}

function initializeTimeline() {
    const modalElement = $("eventModal");
    if (modalElement && window.bootstrap) {
        eventModal = bootstrap.Modal.getOrCreateInstance(modalElement);
    }

    filterForm?.addEventListener("submit", event => {
        event.preventDefault();
        // Khoảng năm là bộ lọc chính; bỏ chọn năm đơn lẻ để tránh điều kiện cũ gây rỗng.
        selectedTimelineYear = null;
        applyLocalFilters();
    });

    searchForm?.addEventListener("submit", event => {
        event.preventDefault();
        applyLocalFilters();
    });

    [startYearSelect, endYearSelect].forEach(select => {
        select?.addEventListener("change", () => {
            selectedTimelineYear = null;
            applyLocalFilters();
        });
    });

    $("timelineCategoryFilters")?.addEventListener("click", event => {
        const button = event.target.closest("[data-category]");
        if (!button) return;
        setCategory(button.dataset.category || "all");
        applyLocalFilters();
    });

    $("timelineAxis")?.addEventListener("click", event => {
        const button = event.target.closest("[data-timeline-year]");
        if (!button) return;
        const year = Number(button.dataset.timelineYear);
        selectedTimelineYear = selectedTimelineYear === year ? null : year;
        applyLocalFilters();
    });

    resetButton?.addEventListener("click", resetTimelineFilters);
    retryButton?.addEventListener("click", loadTimeline);

    timelineList?.addEventListener("click", event => {
        const button = event.target.closest("[data-event-index]");
        if (button) openEventDetail(Number(button.dataset.eventIndex));
    });

    $("timelinePrev")?.addEventListener("click", () => {
        timelineList?.scrollBy({ left: -Math.max(300, timelineList.clientWidth * .82), behavior: "smooth" });
    });
    $("timelineNext")?.addEventListener("click", () => {
        timelineList?.scrollBy({ left: Math.max(300, timelineList.clientWidth * .82), behavior: "smooth" });
    });
    timelineList?.addEventListener("scroll", updateTimelineNavigation, { passive: true });
    window.addEventListener("resize", updateTimelineNavigation);

    loadTimeline();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeTimeline, { once: true });
} else {
    initializeTimeline();
}
