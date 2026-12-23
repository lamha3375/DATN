
document.addEventListener("DOMContentLoaded", () => {
    const PAGE_SIZE = 12;
    const API_PAGE_SIZE = 100;

    const state = {
        skip: 0,
        limit: PAGE_SIZE,
        keyword: "",
        total: 0,
        allCharacters: [],
        faction: "",
        sortBy: "name_asc",
        loadingRequest: 0,
        detailRequest: 0
    };

    const elements = {
        grid: document.getElementById("characterGrid"),
        loading: document.getElementById("characterLoading"),
        error: document.getElementById("characterError"),
        errorMessage: document.getElementById("characterErrorMessage"),
        empty: document.getElementById("characterEmpty"),
        count: document.getElementById("characterCount"),
        pagination: document.getElementById("characterPagination"),
        pageInfo: document.getElementById("pageInfo"),
        prev: document.getElementById("prevPage"),
        next: document.getElementById("nextPage"),
        searchForm: document.getElementById("characterSearchForm"),
        searchInput: document.getElementById("characterSearch"),
        modalBody: document.getElementById("characterModalBody"),
        retry: document.getElementById("retryCharacters"),
        factionFilter: document.getElementById("characterDynastyFilter"),
        sortFilter: document.getElementById("characterSort"),
        resetFilters: document.getElementById("resetCharacterFilters")
    };

    const modalElement = document.getElementById("characterModal");

    const characterModal = (
        modalElement && window.bootstrap
            ? bootstrap.Modal.getOrCreateInstance(modalElement)
            : null
    );

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function normalizeText(value) {
        if (value === null || value === undefined) {
            return "";
        }

        if (Array.isArray(value)) {
            return value.map(normalizeText).filter(Boolean).join(", ");
        }

        if (typeof value === "object") {
            return Object.values(value)
                .map(normalizeText)
                .filter(Boolean)
                .join(", ");
        }

        return String(value).trim();
    }

    function splitValues(value) {
        if (Array.isArray(value)) {
            return value.map(normalizeText).filter(Boolean);
        }

        return normalizeText(value)
            .split(";")
            .map(item => item.trim())
            .filter(Boolean);
    }

    function getCharacterId(character) {
        return normalizeText(character?.id);
    }

    function getFactions(character) {
        const values = character?.factions ??
            character?.faction ??
            character?.faction_name ??
            [];

        return splitValues(values).filter(value =>
            value && !/^(FAC|FACTION)[_-]/i.test(value)
        );
    }

    function getFaction(character) {
        return getFactions(character).join(", ");
    }

    function getInitials(name) {
        const words = String(name || "?")
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        if (!words.length) return "?";

        if (words.length === 1) {
            return words[0].substring(0, 2).toUpperCase();
        }

        return (
            words[words.length - 2][0] +
            words[words.length - 1][0]
        ).toUpperCase();
    }

    function formatAliases(value) {
        return splitValues(value).join(", ");
    }

    function formatLifeYears(character) {
        const birth = normalizeText(character?.birth_year);
        const death = normalizeText(character?.death_year);

        if (!birth && !death) return "";

        return `${birth || "Chưa rõ"} – ${death || "Chưa rõ"}`;
    }

    // Rút gọn theo câu, tránh cắt ngang từ hoặc câu khi hiển thị trên thẻ.
    function makeExcerpt(value, maxLength = 230) {
        const text = normalizeText(value)
            .replace(/\s+/g, " ")
            .trim();

        if (!text || text.length <= maxLength) {
            return text;
        }

        const shortened = text.slice(0, maxLength);
        const sentenceEnd = Math.max(
            shortened.lastIndexOf(". "),
            shortened.lastIndexOf("! "),
            shortened.lastIndexOf("? "),
            shortened.lastIndexOf("; ")
        );

        if (sentenceEnd >= maxLength * 0.55) {
            return shortened.slice(0, sentenceEnd + 1).trim() + "...";
        }

        const wordEnd = shortened.lastIndexOf(" ");
        return shortened.slice(0, wordEnd > 0 ? wordEnd : maxLength).trim() + "...";
    }

    function formatDetailSection(title, value, icon = "") {
        const content = normalizeText(value);

        if (!content) return "";

        return `
            <section class="character-detail-section">
                <h4>
                    ${icon ? `<i class="bi ${escapeHTML(icon)}"></i>` : ""}
                    ${escapeHTML(title)}
                </h4>
                <p>${escapeHTML(content)}</p>
            </section>
        `;
    }

    function formatDetailList(title, value, icon = "") {
        const items = splitValues(value);

        if (!items.length) return "";

        return `
            <section class="character-detail-section">
                <h4>
                    ${icon ? `<i class="bi ${escapeHTML(icon)}"></i>` : ""}
                    ${escapeHTML(title)}
                </h4>
                <ul class="character-detail-list">
                    ${items.map(item => `<li>${escapeHTML(item)}</li>`).join("")}
                </ul>
            </section>
        `;
    }

    function renderOverviewItem(label, value, icon = "") {
        const content = normalizeText(value);

        if (!content) return "";

        return `
            <div class="character-overview-item">
                <span class="character-overview-label">
                    ${icon ? `<i class="bi ${escapeHTML(icon)}"></i>` : ""}
                    ${escapeHTML(label)}
                </span>
                <span class="character-overview-value">
                    ${escapeHTML(content)}
                </span>
            </div>
        `;
    }

    function getRelatedEvents(character) {
        const events = character?.related_events || character?.events;

        if (!Array.isArray(events)) return [];

        return events
            .map(event => {
                if (!event || typeof event !== "object") return null;

                const name = normalizeText(
                    event.event_name || event.name || event.title
                );

                if (!name) return null;

                return {
                    id: normalizeText(event.event_id || event.id),
                    name,
                    date: normalizeText(
                        event.start_date || event.date || event.year
                    ),
                    description: normalizeText(
                        event.description || event.rag_text
                    )
                };
            })
            .filter(Boolean);
    }

    function formatRelatedEvents(character) {
        const events = getRelatedEvents(character);

        if (!events.length) return "";

        return `
            <section class="character-detail-section character-related-events">
                <h4>
                    <i class="bi bi-calendar-event"></i>
                    SỰ KIỆN LIÊN QUAN
                </h4>

                <div class="character-event-list">
                    ${events.map(event => `
                        <a
                            class="character-event-item"
                            href="${event.id
                                ? `timeline.html?eventId=${encodeURIComponent(event.id)}`
                                : "#"}"
                            ${event.id ? "" : 'aria-disabled="true"'}
                        >
                            ${event.date ? `
                                <span class="character-event-date">
                                    ${escapeHTML(event.date)}
                                </span>
                            ` : ""}

                            <h5 class="character-event-name">
                                ${escapeHTML(event.name)}
                            </h5>

                            ${event.description ? `
                                <p class="character-event-description">
                                    ${escapeHTML(makeExcerpt(event.description, 180))}
                                </p>
                            ` : ""}
                        </a>
                    `).join("")}
                </div>
            </section>
        `;
    }

    function showState(type) {
        elements.loading?.classList.toggle("d-none", type !== "loading");
        elements.error?.classList.toggle("d-none", type !== "error");
        elements.empty?.classList.toggle("d-none", type !== "empty");
        elements.grid?.classList.toggle("d-none", type !== "data");

        if (type !== "data") {
            elements.pagination?.classList.add("d-none");
        }
    }

    function showError(message) {
        if (elements.errorMessage) {
            elements.errorMessage.textContent =
                message || "Không thể kết nối đến máy chủ.";
        }

        showState("error");
    }

    function populateFactionFilter() {
        if (!elements.factionFilter) return;

        const selected = state.faction;

        const factions = [
            ...new Set(
                state.allCharacters.flatMap(getFactions)
            )
        ].sort((a, b) => a.localeCompare(b, "vi"));

        elements.factionFilter.innerHTML =
            '<option value="">Tất cả phe phái</option>';

        factions.forEach(faction => {
            const option = document.createElement("option");
            option.value = faction;
            option.textContent = faction;
            elements.factionFilter.appendChild(option);
        });

        elements.factionFilter.value =
            factions.includes(selected) ? selected : "";

        state.faction = elements.factionFilter.value;
    }

    function getFilteredCharacters() {
        let filtered = [...state.allCharacters];

        if (state.faction) {
            filtered = filtered.filter(character =>
                getFactions(character).includes(state.faction)
            );
        }

        filtered.sort((a, b) => {
            const result = normalizeText(a.name).localeCompare(
                normalizeText(b.name),
                "vi",
                { sensitivity: "base" }
            );

            return state.sortBy === "name_desc" ? -result : result;
        });

        return filtered;
    }

    function renderFilteredCharacters() {
        const filtered = getFilteredCharacters();

        state.total = filtered.length;

        if (elements.count) {
            elements.count.textContent = `Tìm thấy ${state.total} nhân vật`;
        }

        const totalPages = Math.ceil(state.total / state.limit);

        if (!totalPages) {
            state.skip = 0;
        } else if (state.skip >= state.total) {
            state.skip = (totalPages - 1) * state.limit;
        }

        const currentCharacters = filtered.slice(
            state.skip,
            state.skip + state.limit
        );

        if (!currentCharacters.length) {
            if (elements.grid) elements.grid.innerHTML = "";
            showState("empty");
            return;
        }

        elements.grid.innerHTML = currentCharacters
            .map(createCharacterCard)
            .join("");

        observeCharacterCards();
        showState("data");
        renderPagination();
    }

    function createCharacterCard(character) {
        const id = getCharacterId(character);
        const name = normalizeText(character.name) || "Chưa xác định";
        const aliases = formatAliases(character.alias);
        const titles = normalizeText(character.titles);
        const role = normalizeText(character.role) || "Nhân vật lịch sử";
        const faction = getFaction(character);
        const lifeYears = formatLifeYears(character);
        const description = makeExcerpt(
            character.bio || character.historical_context ||
            "Thông tin nhân vật đang được cập nhật.",
            230
        );

        return `
            <div class="col-md-6 col-lg-4">
                <article
                    class="character-card"
                    data-reveal
                    role="button"
                    tabindex="0"
                    data-character-id="${escapeHTML(id)}"
                    aria-label="Xem thông tin ${escapeHTML(name)}"
                >
                    <div class="character-portrait">
                        <span class="character-portrait-icon">
                            ${escapeHTML(getInitials(name))}
                        </span>
                        <span class="character-portrait-label">
                            TÂY SƠN SỬ KÝ
                        </span>
                    </div>

                    <div class="character-card-body">
                        <span class="character-category">
                            ${escapeHTML(role)}
                        </span>

                        <h3>${escapeHTML(name)}</h3>

                        ${aliases ? `
                            <p class="character-alias">
                                <strong>Còn được biết đến:</strong>
                                ${escapeHTML(aliases)}
                            </p>
                        ` : ""}

                        ${titles ? `
                            <p class="character-card-titles">
                                ${escapeHTML(titles)}
                            </p>
                        ` : ""}

                        <p class="character-description">
                            ${escapeHTML(description)}
                        </p>

                        <div class="character-card-footer">
                            <div class="character-card-meta">
                                ${faction ? `
                                    <span>
                                        <i class="bi bi-flag me-1"></i>
                                        ${escapeHTML(faction)}
                                    </span>
                                ` : ""}

                                ${lifeYears ? `
                                    <span>
                                        <i class="bi bi-calendar3 me-1"></i>
                                        ${escapeHTML(lifeYears)}
                                    </span>
                                ` : ""}
                            </div>

                            <span class="character-card-action">
                                Khám phá
                                <i class="bi bi-arrow-right"></i>
                            </span>
                        </div>
                    </div>
                </article>
            </div>
        `;
    }

    function observeCharacterCards() {
        const cards = elements.grid?.querySelectorAll("[data-reveal]");

        if (!cards?.length) return;

        if (
            window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
            !("IntersectionObserver" in window)
        ) {
            cards.forEach(card => card.classList.add("is-revealed"));
            return;
        }

        const observer = new IntersectionObserver((entries, currentObserver) => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;

                const card = entry.target;
                const index = [...cards].indexOf(card);

                card.style.animationDelay = `${Math.min(index * 65, 390)}ms`;
                card.classList.add("is-revealed");
                currentObserver.unobserve(card);
            });
        }, {
            threshold: 0.12,
            rootMargin: "0px 0px -35px 0px"
        });

        cards.forEach(card => observer.observe(card));
    }

    async function loadCharacters() {
        const requestId = ++state.loadingRequest;
        showState("loading");

        try {
            let skip = 0;
            let total = 0;
            const allCharacters = [];

            const firstResponse = await ApiClient.get(
                "/api/characters/",
                {
                    limit: API_PAGE_SIZE,
                    skip: 0,
                    ...(state.keyword ? { keyword: state.keyword } : {})
                }
            );

            if (requestId !== state.loadingRequest) return;

            total = Number(firstResponse.total) || 0;

            allCharacters.push(
                ...(Array.isArray(firstResponse.data) ? firstResponse.data : [])
            );

            skip = API_PAGE_SIZE;

            while (skip < total) {
                const response = await ApiClient.get(
                    "/api/characters/",
                    {
                        skip,
                        limit: API_PAGE_SIZE,
                        ...(state.keyword ? { keyword: state.keyword } : {})
                    }
                );

                if (requestId !== state.loadingRequest) return;

                const pageData = Array.isArray(response.data)
                    ? response.data
                    : [];

                if (!pageData.length) break;

                allCharacters.push(...pageData);
                skip += API_PAGE_SIZE;
            }

            if (requestId !== state.loadingRequest) return;

            const uniqueCharacters = new Map();

            allCharacters.forEach(character => {
                const id = getCharacterId(character);
                if (id) uniqueCharacters.set(id, character);
            });

            state.allCharacters = [...uniqueCharacters.values()];
            state.skip = 0;

            populateFactionFilter();
            renderFilteredCharacters();

        } catch (error) {
            if (requestId !== state.loadingRequest) return;

            console.error("Character API error:", error);
            showError(error.message);
        }
    }

    function renderPagination() {
        const totalPages = Math.ceil(state.total / state.limit);
        const currentPage = Math.floor(state.skip / state.limit) + 1;

        if (!elements.pagination) return;

        elements.pagination.classList.toggle("d-none", totalPages <= 1);

        if (elements.pageInfo) {
            elements.pageInfo.textContent =
                `${currentPage} / ${Math.max(totalPages, 1)}`;
        }

        if (elements.prev) elements.prev.disabled = currentPage <= 1;
        if (elements.next) elements.next.disabled = currentPage >= totalPages;
    }

    async function showCharacterDetail(characterId) {
        if (!characterId || !characterModal || !elements.modalBody) return;

        const requestId = ++state.detailRequest;

        characterModal.show();

        elements.modalBody.innerHTML = `
            <div class="character-state">
                <div class="spinner-border" role="status"></div>
                <p>Đang tải thông tin nhân vật...</p>
            </div>
        `;

        try {
            const response = await ApiClient.get(
                `/api/characters/${encodeURIComponent(characterId)}`
            );

            if (requestId !== state.detailRequest) return;

            const character = response?.data;

            if (!character) {
                throw new Error("Không tìm thấy thông tin nhân vật.");
            }

            renderCharacterDetail(character);

        } catch (error) {
            if (requestId !== state.detailRequest) return;

            console.error("Character detail error:", error);

            elements.modalBody.innerHTML = `
                <div class="character-state">
                    <i class="bi bi-exclamation-circle"></i>
                    <h3>Không thể tải thông tin</h3>
                    <p>${escapeHTML(error.message)}</p>
                </div>
            `;
        }
    }

    function renderCharacterDetail(character) {
        const name = normalizeText(character.name) || "Chưa xác định";
        const aliases = formatAliases(character.alias);
        const titles = normalizeText(character.titles);
        const role = normalizeText(character.role);
        const factions = getFaction(character);
        const period = normalizeText(character.period);
        const lifeYears = formatLifeYears(character);

        // Gom thông tin nhận diện vào một cụm, tránh các khối rời rạc quá lớn.
        const overview = [
            renderOverviewItem("Tên gọi khác", aliases, "bi-person-lines-fill"),
            renderOverviewItem("Năm sinh – năm mất", lifeYears, "bi-calendar3"),
            renderOverviewItem("Nơi sinh", character.birth_place_name, "bi-geo-alt"),
            renderOverviewItem("Nơi mất", character.death_place_name, "bi-geo"),
            renderOverviewItem("Chức tước / danh hiệu", titles, "bi-award"),
            renderOverviewItem("Vai trò", role, "bi-person-badge"),
            renderOverviewItem("Phe phái", factions, "bi-flag"),
            renderOverviewItem("Giai đoạn lịch sử", period, "bi-calendar-range")
        ].filter(Boolean).join("");

        const sections = [
            formatDetailSection("THÂN THẾ VÀ TIỂU SỬ", character.bio, "bi-book"),
            formatDetailSection("BỐI CẢNH LỊCH SỬ", character.historical_context, "bi-clock-history"),
            formatDetailSection("QUÁ TRÌNH HOẠT ĐỘNG", character.career_history, "bi-journal-text"),
            formatDetailSection("HOẠT ĐỘNG QUÂN SỰ", character.military_activities, "bi-shield"),
            formatDetailSection("HOẠT ĐỘNG CHÍNH TRỊ", character.political_activities, "bi-bank"),
            formatDetailSection("QUAN HỆ GIA ĐÌNH", character.family_relations, "bi-people"),
            formatDetailSection("QUAN HỆ LỊCH SỬ", character.relationships_context, "bi-diagram-3"),
            formatDetailSection("ĐÓNG GÓP LỊCH SỬ", character.contributions, "bi-award"),
            formatDetailSection("ĐÁNH GIÁ LỊCH SỬ", character.historical_assessment, "bi-journal-check"),
            formatRelatedEvents(character)
        ].filter(Boolean).join("");

        elements.modalBody.innerHTML = `
            <div class="character-detail">
                <header class="character-detail-header">
                    <span class="character-category">
                        ${escapeHTML(role || "NHÂN VẬT LỊCH SỬ")}
                    </span>

                    <h2 class="character-detail-title">
                        ${escapeHTML(name)}
                    </h2>

                    ${titles ? `
                        <p class="character-detail-subtitle">
                            ${escapeHTML(titles)}
                        </p>
                    ` : ""}

                    ${lifeYears ? `
                        <span class="character-detail-life">
                            <i class="bi bi-calendar3"></i>
                            ${escapeHTML(lifeYears)}
                        </span>
                    ` : ""}
                </header>

                ${overview ? `
                    <section class="character-overview">
                        <div class="character-overview-grid">
                            ${overview}
                        </div>
                    </section>
                ` : ""}

                <div class="character-detail-content">
                    ${sections || `
                        <div class="character-detail-section">
                            <p>Thông tin chi tiết đang được cập nhật.</p>
                        </div>
                    `}
                </div>
            </div>
        `;
    }

    elements.factionFilter?.addEventListener("change", () => {
        state.faction = elements.factionFilter.value;
        state.skip = 0;
        renderFilteredCharacters();
    });

    elements.sortFilter?.addEventListener("change", () => {
        state.sortBy = elements.sortFilter.value || "name_asc";
        state.skip = 0;
        renderFilteredCharacters();
    });

    elements.resetFilters?.addEventListener("click", () => {
        state.keyword = "";
        state.faction = "";
        state.sortBy = "name_asc";
        state.skip = 0;

        if (elements.searchInput) elements.searchInput.value = "";
        if (elements.factionFilter) elements.factionFilter.value = "";
        if (elements.sortFilter) elements.sortFilter.value = "name_asc";

        loadCharacters();
    });

    elements.searchForm?.addEventListener("submit", event => {
        event.preventDefault();

        state.keyword = elements.searchInput?.value.trim() || "";
        state.skip = 0;

        loadCharacters();
    });

    elements.prev?.addEventListener("click", () => {
        if (state.skip >= state.limit) {
            state.skip -= state.limit;
            renderFilteredCharacters();
        }
    });

    elements.next?.addEventListener("click", () => {
        if (state.skip + state.limit < state.total) {
            state.skip += state.limit;
            renderFilteredCharacters();
        }
    });

    elements.grid?.addEventListener("click", event => {
        const card = event.target.closest(
            ".character-card[data-character-id]"
        );

        if (card) showCharacterDetail(card.dataset.characterId);
    });

    elements.grid?.addEventListener("keydown", event => {
        const card = event.target.closest(
            ".character-card[data-character-id]"
        );

        if (!card || !["Enter", " "].includes(event.key)) return;

        event.preventDefault();
        showCharacterDetail(card.dataset.characterId);
    });

    elements.retry?.addEventListener("click", loadCharacters);

    loadCharacters();
});
