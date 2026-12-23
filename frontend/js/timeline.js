
/* =========================================
   TIMELINE – TÂY SƠN SỬ KÝ
   API integration + Deep link by event_id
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

/* =========================================
   UTILITIES
========================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function normalizeText(value) {
    if (value === null || value === undefined) return "";

    if (Array.isArray(value)) {
        return value.map(normalizeText).filter(Boolean).join(", ");
    }

    if (typeof value === "object") {
        return String(
            value.name ??
            value.event_name ??
            value.title ??
            value.location_name ??
            ""
        );
    }

    return String(value).trim();
}

function normalizeSearchText(value) {
    return normalizeText(value)
        .normalize("NFC")
        .toLocaleLowerCase("vi")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .trim();
}

function getEventId(event) {
    return String(
        event?.event_id ??
        event?.id ??
        event?.eventId ??
        ""
    ).trim();
}

function extractYear(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
        return value;
    }

    const text = String(value).trim();

    const direct = text.match(/^(-?\d{1,4})$/);
    if (direct) return Number(direct[1]);

    const match = text.match(
        /(?:^|[^0-9])(1[0-9]{3}|20[0-9]{2})(?=$|[^0-9])/
    );

    return match ? Number(match[1]) : null;
}

function getEventYear(event) {
    const candidates = [
        event?.year,
        event?.start_date,
        event?.startDate,
        event?.start_year,
        event?.startYear,
        event?.date
    ];

    for (const candidate of candidates) {
        const year = extractYear(candidate);
        if (year !== null) return year;
    }

    return null;
}

function getStartDate(event) {
    return event?.start_date ??
        event?.startDate ??
        event?.start_year ??
        event?.startYear ??
        event?.year ??
        event?.date ??
        "";
}

function getEndDate(event) {
    return event?.end_date ??
        event?.endDate ??
        event?.end_year ??
        event?.endYear ??
        "";
}

function getEventName(event) {
    return event?.event_name ??
        event?.name ??
        event?.title ??
        event?.eventName ??
        "Sự kiện lịch sử";
}

function getEventDescription(event) {
    return event?.description ??
        event?.rag_text ??
        event?.summary ??
        "Chưa có mô tả cho sự kiện này.";
}

function getEventType(event) {
    return event?.event_type ??
        event?.eventType ??
        event?.type ??
        "";
}

function getRelatedNames(value) {
    if (!value) return [];

    const values = Array.isArray(value) ? value : [value];

    return values.map(item => {
        if (item && typeof item === "object") {
            return item.name ??
                item.person_name ??
                item.location_name ??
                item.title ??
                "";
        }

        return String(item).trim();
    }).filter(Boolean);
}

function getRelatedPeople(value) {
    const items = Array.isArray(value) ? value : (value ? [value] : []);
    return items.map(item => {
        if (item && typeof item === "object") {
            return {
                id: item.business_id || item.person_id || item.id || "",
                name: item.name || item.person_name || item.full_name || ""
            };
        }
        return { id: "", name: String(item || "").trim() };
    }).filter(item => item.name);
}

function formatList(value) {
    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "Chưa có thông tin";
    }

    if (Array.isArray(value)) {
        return getRelatedNames(value).join(", ") ||
            "Chưa có thông tin";
    }

    if (typeof value === "object") {
        return normalizeText(value) || "Chưa có thông tin";
    }

    return String(value);
}

/* =========================================
   NORMALIZE API RESPONSE
========================================= */

function normalizeEvents(response) {
    if (Array.isArray(response)) {
        return flattenEvents(response);
    }

    if (!response || typeof response !== "object") {
        return [];
    }

    const candidates = [
        response.events,
        response.items,
        response.results,
        response.timeline,
        response.data
    ];

    for (const candidate of candidates) {
        if (Array.isArray(candidate)) {
            return flattenEvents(candidate);
        }
    }

    for (const nested of [
        response.data,
        response.result,
        response.payload
    ]) {
        if (nested && typeof nested === "object") {
            const found = normalizeEvents(nested);
            if (found.length) return found;
        }
    }

    return [];
}

function flattenEvents(items) {
    const result = [];

    items.forEach(item => {
        if (!item || typeof item !== "object") return;

        if (Array.isArray(item.events)) {
            item.events.forEach(event => {
                result.push({
                    ...event,
                    year: event.year ?? item.year
                });
            });
        } else {
            result.push(item);
        }
    });

    // Loại bỏ sự kiện trùng ID, không loại sự kiện thiếu ID.
    const seen = new Set();

    return result.filter(event => {
        const id = getEventId(event);

        if (!id) return true;
        if (seen.has(id)) return false;

        seen.add(id);
        return true;
    });
}

/* =========================================
   UI STATES
========================================= */

function showLoading() {
    timelineLoading?.classList.remove("d-none");
    timelineError?.classList.add("d-none");
    timelineEmpty?.classList.add("d-none");

    if (timelineList) timelineList.innerHTML = "";

    if (timelineCount) {
        timelineCount.textContent = "Đang tải dữ liệu lịch sử...";
    }
}

function hideLoading() {
    timelineLoading?.classList.add("d-none");
}

function showError(message) {
    hideLoading();

    timelineError?.classList.remove("d-none");
    timelineEmpty?.classList.add("d-none");

    if (timelineErrorMessage) {
        timelineErrorMessage.textContent =
            message || "Không thể kết nối đến máy chủ.";
    }

    if (timelineList) timelineList.innerHTML = "";

    if (timelineCount) {
        timelineCount.textContent = "Không thể tải dữ liệu.";
    }
}

function showEmpty() {
    hideLoading();

    timelineEmpty?.classList.remove("d-none");
    timelineError?.classList.add("d-none");

    if (timelineCount) {
        timelineCount.textContent =
            "Không tìm thấy sự kiện phù hợp.";
    }

    if (timelineList) timelineList.innerHTML = "";
}

/* =========================================
   FETCH API
========================================= */

async function fetchTimeline() {
    if (window.ApiClient) {
        return await window.ApiClient.get(TIMELINE_API_URL);
    }

    const apiBaseUrl = (
        window.APP_CONFIG?.API_BASE_URL ||
        "http://127.0.0.1:8000"
    ).replace(/\/+$/, "");

    const response = await fetch(
        `${apiBaseUrl}${TIMELINE_API_URL}`,
        {
            method: "GET",
            headers: {
                Accept: "application/json"
            }
        }
    );

    if (!response.ok) {
        throw new Error(
            `Không thể tải dữ liệu. HTTP ${response.status}`
        );
    }

    return await response.json();
}

/* =========================================
   YEAR FILTER
========================================= */

function populateYearOptions(events) {
    if (!startYearSelect || !endYearSelect) return;

    const years = [
        ...new Set(
            events
                .map(getEventYear)
                .filter(year => year !== null)
        )
    ].sort((a, b) => a - b);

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

    if (years.includes(Number(previousStart))) {
        startYearSelect.value = previousStart;
    }

    if (years.includes(Number(previousEnd))) {
        endYearSelect.value = previousEnd;
    }
}

/* =========================================
   EVENT CLASSIFICATION
========================================= */

function classifyEvent(event) {
    const raw = [
        getEventType(event),
        event?.sub_event_type,
        event?.period_group,
        ...(Array.isArray(event?.tags)
            ? event.tags
            : [event?.tags])
    ]
        .filter(Boolean)
        .join(" ");

    const text = normalizeSearchText(raw);

    if (/khoi nghia|noi day|khoi binh/.test(text)) {
        return "Khởi nghĩa";
    }

    if (
        /quan su|chien dich|tran|danh|quan doi|tien quan|dai pha/.test(text)
    ) {
        return "Quân sự";
    }

    if (
        /ngoai giao|bang giao|su than|hiep uoc|diplomatic/.test(text)
    ) {
        return "Ngoại giao";
    }

    if (
        /van hoa|giao duc|van hoc|khoa cu/.test(text)
    ) {
        return "Văn hóa";
    }

    if (
        /chinh tri|hanh chinh|len ngoi|the che|cai cach/.test(text)
    ) {
        return "Chính trị";
    }

    const fallback = normalizeSearchText(
        `${getEventName(event)} ${getEventDescription(event)}`
    );

    if (/khoi nghia|noi day/.test(fallback)) {
        return "Khởi nghĩa";
    }

    if (/tran|chien dich|tien quan|dai pha|danh bai/.test(fallback)) {
        return "Quân sự";
    }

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

/* =========================================
   TIMELINE AXIS
========================================= */

function renderTimelineAxis(events) {
    const axis = $("timelineAxis");
    if (!axis) return;

    const years = [
        ...new Set(
            events
                .map(getEventYear)
                .filter(year => year !== null)
        )
    ].sort((a, b) => a - b);

    const counts = new Map();

    events.forEach(event => {
        const year = getEventYear(event);

        if (year !== null) {
            counts.set(year, (counts.get(year) || 0) + 1);
        }
    });

    axis.innerHTML = years.length
        ? years.map(year => {
            const active = selectedTimelineYear === year;

            return `
                <button
                    type="button"
                    class="timeline-axis-point ${active ? "active" : ""}"
                    data-timeline-year="${year}"
                    aria-pressed="${active}"
                    aria-label="Xem ${counts.get(year) || 0} sự kiện năm ${year}"
                >
                    <span class="timeline-axis-dot"></span>
                    <span>${year}</span>
                    <small>${counts.get(year) || 0} sự kiện</small>
                </button>
            `;
        }).join("")
        : '<p class="timeline-axis-empty">Chưa có mốc thời gian xác định.</p>';
}

/* =========================================
   EVENT CARD
========================================= */

function renderEventCard(event, index) {
    const category = classifyEvent(event);

    const relatedPeople = getRelatedPeople(
        event.people ?? event.characters ?? event.character
    );
    const people = relatedPeople.map(person => person.name);

    const places = getRelatedNames(
        event.location ??
        event.locations ??
        event.places
    );

    const date = getStartDate(event);
    const endDate = getEndDate(event);
    const eventId = getEventId(event);

    const tags = getRelatedNames(event.tags).slice(0, 3);

    const related = [
        ...people.slice(0, 2).map(name => `
            <span>
                <i class="bi bi-person" aria-hidden="true"></i>
                ${escapeHTML(name)}
            </span>
        `),
        ...places.slice(0, 1).map(name => `
            <span>
                <i class="bi bi-geo-alt" aria-hidden="true"></i>
                ${escapeHTML(name)}
            </span>
        `)
    ].join("");

    return `
        <article
            class="timeline-event-card"
            data-event-index="${index}"
            data-category="${escapeHTML(category)}"
            data-event-id="${escapeHTML(eventId)}"
            role="button"
            tabindex="0"
            aria-label="Mở hồ sơ sự kiện ${escapeHTML(getEventName(event))}"
        >
            <div class="timeline-card-art" aria-hidden="true">
                ${event.image_url ? `<img class="timeline-card-image" src="${escapeHTML(event.image_url)}" alt="" loading="lazy">` : `<i class="bi ${categoryIcon(category)}"></i>`}
                <span class="timeline-card-year">
                    ${getEventYear(event) ?? "—"}
                </span>
            </div>

            <div class="timeline-event-content">
                <div class="timeline-event-meta">
                    <span class="timeline-event-type">
                        ${escapeHTML(category)}
                    </span>

                    <span class="timeline-event-date">
                        <i class="bi bi-calendar3" aria-hidden="true"></i>
                        ${escapeHTML(String(date || "Chưa xác định"))}
                        ${
                            endDate
                                ? " — " + escapeHTML(String(endDate))
                                : ""
                        }
                    </span>
                </div>

                <h3 class="timeline-event-title">
                    ${escapeHTML(getEventName(event))}
                </h3>

                <p class="timeline-event-description">
                    ${escapeHTML(getEventDescription(event))}
                </p>

                <div class="timeline-card-related">
                    ${
                        related ||
                        tags.map(tag => `
                            <span>${escapeHTML(tag)}</span>
                        `).join("") ||
                        "<span>Chưa có liên kết thực thể</span>"
                    }
                </div>

                <div class="timeline-event-footer">
                    <span
                        class="timeline-event-location"
                        title="${escapeHTML(places.join(", "))}"
                    >
                        <i class="bi bi-geo-alt" aria-hidden="true"></i>
                        ${escapeHTML(
                            places[0] || "Chưa xác định địa danh"
                        )}
                    </span>

                    <span class="timeline-event-detail">
                        Mở hồ sơ <i class="bi bi-arrow-right" aria-hidden="true"></i>
                    </span>
                </div>
            </div>
        </article>
    `;
}

/* =========================================
   NAVIGATION
========================================= */

function updateTimelineNavigation() {
    const previous = $("timelinePrev");
    const next = $("timelineNext");

    if (!timelineList || !previous || !next) return;

    const maxScroll =
        timelineList.scrollWidth - timelineList.clientWidth;

    previous.disabled = timelineList.scrollLeft <= 2;

    next.disabled =
        maxScroll <= 2 ||
        timelineList.scrollLeft >= maxScroll - 2;
}

/* =========================================
   RENDER TIMELINE
========================================= */

function renderTimeline(events) {
    hideLoading();

    timelineError?.classList.add("d-none");
    timelineEmpty?.classList.add("d-none");

    if (!timelineList) return;

    renderTimelineAxis(allTimelineEvents);

    const title = $("timelineSelectedPeriod");

    const knownYears = allTimelineEvents.map(getEventYear).filter(year => year !== null);
    const minYear = knownYears.length ? Math.min(...knownYears) : null;
    const maxYear = knownYears.length ? Math.max(...knownYears) : null;

    if (title) {
        title.textContent = selectedTimelineYear
            ? `Những sự kiện năm ${selectedTimelineYear}`
            : (minYear !== null ? `Toàn bộ tư liệu (${minYear} – ${maxYear})` : "Toàn bộ sự kiện trong tư liệu");
    }

    const rangeLabel = $("timelineDataRange");
    if (rangeLabel) {
        rangeLabel.textContent = minYear !== null
            ? `Niên đại ghi nhận: ${minYear} – ${maxYear}`
            : "Chưa đủ dữ liệu xác định niên đại";
    }

    const sorted = [...events].sort((a, b) => {
        const yearDiff =
            (getEventYear(a) ?? 9999) -
            (getEventYear(b) ?? 9999);

        return yearDiff ||
            String(getStartDate(a)).localeCompare(
                String(getStartDate(b)),
                "vi"
            );
    });

    currentTimelineEvents = sorted;

    if (!sorted.length) {
        showEmpty();
        renderTimelineAxis(allTimelineEvents);
        updateTimelineNavigation();
        return;
    }

    timelineList.innerHTML = sorted
        .map((event, index) => renderEventCard(event, index))
        .join("");

    const yearCount = new Set(
        sorted
            .map(getEventYear)
            .filter(year => year !== null)
    ).size;

    if (timelineCount) {
        timelineCount.textContent =
            `Hiển thị ${sorted.length} sự kiện thuộc ${yearCount} mốc thời gian.`;
    }

    requestAnimationFrame(updateTimelineNavigation);
}

/* =========================================
   FILTERS
========================================= */

function applyLocalFilters() {
    const startYear = startYearSelect?.value
        ? Number(startYearSelect.value)
        : null;

    const endYear = endYearSelect?.value
        ? Number(endYearSelect.value)
        : null;

    const keyword = normalizeSearchText(
        keywordInput?.value || ""
    );

    if (
        startYear !== null &&
        endYear !== null &&
        startYear > endYear
    ) {
        showError("Năm bắt đầu không được lớn hơn năm kết thúc.");
        return;
    }

    const filtered = allTimelineEvents.filter(event => {
        const year = getEventYear(event);

        if (
            startYear !== null &&
            (year === null || year < startYear)
        ) {
            return false;
        }

        if (
            endYear !== null &&
            (year === null || year > endYear)
        ) {
            return false;
        }

        if (
            selectedTimelineYear !== null &&
            year !== selectedTimelineYear
        ) {
            return false;
        }

        if (
            selectedTimelineCategory !== "all" &&
            classifyEvent(event) !== selectedTimelineCategory
        ) {
            return false;
        }

        if (keyword) {
            const people = getRelatedNames(
                event.people ??
                event.characters ??
                event.character
            ).join(" ");

            const places = getRelatedNames(
                event.location ??
                event.locations ??
                event.places
            ).join(" ");

            const searchable = normalizeSearchText([
                getEventId(event),
                getEventName(event),
                getEventDescription(event),
                getEventType(event),
                event?.period,
                event?.period_group,
                event?.result,
                event?.significance,
                formatList(event?.tags),
                people,
                places,
                getStartDate(event),
                getEndDate(event)
            ].join(" "));

            if (!searchable.includes(keyword)) {
                return false;
            }
        }

        return true;
    });

    renderTimeline(filtered);
}

function setCategory(category) {
    selectedTimelineCategory = category;

    $("timelineCategoryFilters")
        ?.querySelectorAll("[data-category]")
        .forEach(button => {
            const active =
                button.dataset.category === category;

            button.classList.toggle("active", active);

            button.setAttribute(
                "aria-pressed",
                String(active)
            );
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

/* =========================================
   EVENT DETAIL MODAL
========================================= */

function openEventDetail(index) {
    const event = currentTimelineEvents[index];

    if (!event || !eventModalBody) return;

    const relatedPeople = getRelatedPeople(event.people ?? event.characters ?? event.character);
    const people = relatedPeople.map(person => person.name);

    const places = getRelatedNames(
        event.location ??
        event.locations ??
        event.places
    );

    const eventId = getEventId(event);
    const relatedSources = Array.isArray(event.sources) ? event.sources : [];

    const sourceMarkup = relatedSources.map(item => {
        const source = item?.source && typeof item.source === "object"
            ? item.source
            : (item?.properties && typeof item.properties === "object"
                ? item.properties
                : item || {});
        const title = source.title || source.name || source.source_name ||
            "Nguồn tư liệu chưa có tên";
        const author = source.author || source.creator || "";
        const year = source.publication_year || source.year || "";
        const pages = source.note_page || source.pages || source.page_number || "";
        const rawUrl = source.link || source.url || source.reference_url || "";
        let safeUrl = "";

        if (typeof rawUrl === "string" && rawUrl.trim()) {
            try {
                const parsed = new URL(rawUrl.trim());
                if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                    safeUrl = parsed.href;
                }
            } catch (_) {}
        }

        const label = safeUrl
            ? `<a href="${escapeHTML(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(title)}</a>`
            : escapeHTML(title);
        const metadata = [author, year, pages ? `tr. ${pages}` : ""]
            .filter(Boolean).map(value => escapeHTML(value)).join(" · ");

        return `<li>${label}${metadata ? `<small>${metadata}</small>` : ""}</li>`;
    }).join("");

    const imageMarkup = event.image_url
        ? `<img class="event-detail-image" src="${escapeHTML(event.image_url)}" alt="${escapeHTML(getEventName(event))}">`
        : "";
    const imageCredit = event.image_source_url
        ? `<p class="event-detail-image-credit">Ảnh: ${escapeHTML(event.image_author || "Chưa rõ tác giả")} · ${escapeHTML(event.image_license || "Chưa rõ giấy phép")} · <a href="${escapeHTML(event.image_source_url)}" target="_blank" rel="noopener noreferrer">Nguồn ảnh</a></p>`
        : "";
    const imageManagerButton = window.HistoryImageManager?.buttonMarkup("event", eventId, getEventName(event)) || "";

    const detail = (heading, value) => `
        <section class="event-detail-section">
            <h4>${escapeHTML(heading)}</h4>
            <p>${escapeHTML(
                value || "Chưa có thông tin trong dữ liệu hiện tại."
            )}</p>
        </section>
    `;

    eventModalBody.innerHTML = `
        <div class="event-detail-year">
            ${getEventYear(event) ?? "—"}
        </div>

        <h2 class="event-detail-title">
            ${escapeHTML(getEventName(event))}
        </h2>

        ${imageMarkup}
        ${imageCredit}
        ${imageManagerButton}

        <div class="event-detail-meta">
            <span>
                <i class="bi bi-calendar3" aria-hidden="true"></i>
                ${escapeHTML(String(getStartDate(event) || "Chưa xác định"))}
                ${
                    getEndDate(event)
                        ? " — " + escapeHTML(String(getEndDate(event)))
                        : ""
                }
            </span>

            <span>${escapeHTML(classifyEvent(event))}</span>

            ${
                eventId
                    ? `<span>Mã sự kiện: ${escapeHTML(eventId)}</span>`
                    : ""
            }
        </div>

        ${detail(
            "BỐI CẢNH VÀ DIỄN BIẾN",
            event.description ?? event.rag_text
        )}

        ${detail("KẾT QUẢ", event.result ?? event.outcome)}

        ${detail("Ý NGHĨA LỊCH SỬ", event.significance)}

        <section class="event-detail-section">
            <h4>NHÂN VẬT LIÊN QUAN</h4>

            <div class="event-detail-related-list">
                ${
                    people.length
                        ? relatedPeople.map(person => {
                            const label = `
                                <i class="bi bi-person" aria-hidden="true"></i>
                                ${escapeHTML(person.name)}
                                <i class="bi bi-arrow-up-right" aria-hidden="true"></i>
                            `;
                            return person.id
                                ? `<a class="event-related-person" href="characters.html?id=${encodeURIComponent(person.id)}">${label}</a>`
                                : `<span class="event-related-person is-unlinked">${label}</span>`;
                        }).join("")
                        : "<span>Chưa có liên kết nhân vật.</span>"
                }
            </div>
        </section>

        <section class="event-detail-section">
            <h4>ĐỊA DANH LIÊN QUAN</h4>

            <div class="event-detail-related-list">
                ${
                    places.length
                        ? places.map(name => `
                            <span>
                                <i class="bi bi-geo-alt" aria-hidden="true"></i>
                                ${escapeHTML(name)}
                            </span>
                        `).join("")
                        : "<span>Chưa có liên kết địa danh.</span>"
                }
            </div>
        </section>

        <section class="event-detail-section event-detail-sources">
            <h4>TƯ LIỆU LIÊN QUAN</h4>
            <ol>${sourceMarkup || "<li>Chưa có nguồn tư liệu được liên kết với sự kiện này trong dữ liệu hiện tại.</li>"}</ol>
        </section>

        
    `;

    eventModal?.show();
}

/* =========================================
   DEEP LINK
   timeline.html?eventId=EVT_001
========================================= */

function getRequestedEventId() {
    const params = new URLSearchParams(window.location.search);

    return (
        params.get("eventId") ||
        params.get("event_id") ||
        ""
    ).trim();
}

function findEventById(eventId) {
    if (!eventId) return null;

    const normalizedId = eventId.trim().toLocaleLowerCase("vi");

    return allTimelineEvents.find(event => {
        return getEventId(event).toLocaleLowerCase("vi") === normalizedId;
    }) || null;
}

function openEventFromUrl() {
    const requestedId = getRequestedEventId();

    if (!requestedId) return;

    const event = findEventById(requestedId);

    if (!event) {
        console.warn(
            `[Timeline] Không tìm thấy sự kiện có event_id=${requestedId}`
        );

        if (timelineCount) {
            timelineCount.textContent =
                `Không tìm thấy sự kiện có mã ${requestedId}.`;
        }

        return;
    }

    const year = getEventYear(event);

    // Bỏ các bộ lọc có thể khiến sự kiện bị ẩn.
    if (startYearSelect) startYearSelect.value = "";
    if (endYearSelect) endYearSelect.value = "";
    if (keywordInput) keywordInput.value = "";

    setCategory("all");

    selectedTimelineYear = year;

    if (year !== null) {
        const yearValue = String(year);

        if (
            startYearSelect &&
            [...startYearSelect.options].some(option => option.value === yearValue)
        ) {
            startYearSelect.value = yearValue;
        }

        if (
            endYearSelect &&
            [...endYearSelect.options].some(option => option.value === yearValue)
        ) {
            endYearSelect.value = yearValue;
        }
    }

    applyLocalFilters();

    const index = currentTimelineEvents.findIndex(item =>
        getEventId(item).toLocaleLowerCase("vi") ===
        requestedId.toLocaleLowerCase("vi")
    );

    if (index < 0) return;

    const card = timelineList?.querySelector(
        `[data-event-id="${CSS.escape(requestedId)}"]`
    );

    if (card) {
        card.scrollIntoView({
            behavior: "smooth",
            block: "center",
            inline: "center"
        });
    }

    // Mở modal sau khi danh sách đã render.
    window.setTimeout(() => {
        openEventDetail(index);
    }, 450);
}

/* =========================================
   LOAD DATA
========================================= */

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

        // Xử lý liên kết từ trang Nhân vật.
        openEventFromUrl();

    } catch (error) {
        console.error("[Timeline] Lỗi tải dữ liệu:", error);

        showError(
            error?.message ||
            "Không thể tải dữ liệu dòng thời gian."
        );
    }
}

/* =========================================
   INITIALIZATION
========================================= */

function initializeTimeline() {
    const modalElement = $("eventModal");

    if (modalElement && window.bootstrap) {
        eventModal = bootstrap.Modal.getOrCreateInstance(
            modalElement
        );
    }

    filterForm?.addEventListener("submit", event => {
        event.preventDefault();

        selectedTimelineYear = null;

        applyLocalFilters();
    });

    searchForm?.addEventListener("submit", event => {
        event.preventDefault();

        selectedTimelineYear = null;

        applyLocalFilters();
    });

    [startYearSelect, endYearSelect].forEach(select => {
        select?.addEventListener("change", () => {
            selectedTimelineYear = null;

            applyLocalFilters();
        });
    });

    $("timelineCategoryFilters")?.addEventListener(
        "click",
        event => {
            const button = event.target.closest("[data-category]");

            if (!button) return;

            setCategory(button.dataset.category || "all");

            applyLocalFilters();
        }
    );

    $("timelineAxis")?.addEventListener("click", event => {
        const button = event.target.closest("[data-timeline-year]");

        if (!button) return;

        const year = Number(button.dataset.timelineYear);

        selectedTimelineYear =
            selectedTimelineYear === year ? null : year;

        applyLocalFilters();
    });

    resetButton?.addEventListener(
        "click",
        resetTimelineFilters
    );

    retryButton?.addEventListener(
        "click",
        loadTimeline
    );

    timelineList?.addEventListener("click", event => {
        const card = event.target.closest(".timeline-event-card[data-event-index]");
        if (card) openEventDetail(Number(card.dataset.eventIndex));
    });

    timelineList?.addEventListener("keydown", event => {
        const card = event.target.closest(".timeline-event-card[data-event-index]");
        if (!card || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        openEventDetail(Number(card.dataset.eventIndex));
    });

    document.addEventListener("history-image:saved", event => {
        const saved = event.detail || {};
        if (saved.type !== "event") return;
        const item = allTimelineEvents.find(candidate => getEventId(candidate) === saved.entity_id);
        if (!item) return;
        item.image_url = saved.image_url;
        item.image_source_url = saved.image_source_url;
        item.image_author = saved.image_author;
        item.image_license = saved.image_license;
        renderTimeline(currentTimelineEvents);
        const index = currentTimelineEvents.findIndex(candidate => getEventId(candidate) === saved.entity_id);
        if (index >= 0) openEventDetail(index);
    });

    $("timelinePrev")?.addEventListener("click", () => {
        timelineList?.scrollBy({
            left: -Math.max(300, timelineList.clientWidth * 0.82),
            behavior: "smooth"
        });
    });

    $("timelineNext")?.addEventListener("click", () => {
        timelineList?.scrollBy({
            left: Math.max(300, timelineList.clientWidth * 0.82),
            behavior: "smooth"
        });
    });

    timelineList?.addEventListener(
        "scroll",
        updateTimelineNavigation,
        { passive: true }
    );

    window.addEventListener(
        "resize",
        updateTimelineNavigation
    );

    loadTimeline();
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeTimeline,
        { once: true }
    );
} else {
    initializeTimeline();
}
