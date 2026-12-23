/* =========================================================
   CHARACTERS PAGE – TÂY SƠN SỬ KÝ
   Character archive / Historical profile
========================================================= */

(() => {
  "use strict";

  /* ---------------------------------------------------------
     CONFIG
  --------------------------------------------------------- */

const API_BASE = (
    window.APP_CONFIG?.API_BASE_URL ||
    window.API_BASE_URL ||
    window.API_URL ||
    "http://127.0.0.1:8000"
).replace(/\/$/, "");

const CHARACTERS_API = `${API_BASE}/api/characters/`;

  const PAGE_SIZE = 12;
  const PAGE_FETCH_LIMIT = 200;

  const $ = (id) => document.getElementById(id);

  const elements = {
    grid: $("characterGrid"),
    loading: $("characterLoading"),
    error: $("characterError"),
    errorMessage: $("characterErrorMessage"),
    empty: $("characterEmpty"),
    count: $("characterCount"),
    pagination: $("characterPagination"),
    pageInfo: $("pageInfo"),
    prevPage: $("prevPage"),
    nextPage: $("nextPage"),

    searchForm: $("characterSearchForm"),
    search: $("characterSearch"),
    factionFilter: $("characterDynastyFilter"),
    sort: $("characterSort"),
    reset: $("resetCharacterFilters"),
    retry: $("retryCharacters"),

    modal: $("characterModal"),
    modalBody: $("characterModalBody"),
    profilePage: $("characterProfilePage"),
    profileContent: $("characterProfileContent")
  };

  /* ---------------------------------------------------------
     STATE
  --------------------------------------------------------- */

  let allCharacters = [];
  let filteredCharacters = [];
  let currentPage = 1;
  let currentKeyword = "";
  let currentFaction = "";
  let currentSort = "name_asc";
  let bootstrapModal = null;

  /* ---------------------------------------------------------
     HELPERS
  --------------------------------------------------------- */

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
      const map = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
      };
      return map[char];
    });
  }

  function normalizeText(value) {
    return String(value ?? "")
      .normalize("NFC")
      .toLocaleLowerCase("vi")
      .trim()
      .replace(/\s+/g, " ");
  }

  function cleanText(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return String(value);
    return "";
  }

  function parseList(value) {
    if (Array.isArray(value)) return value;

    if (value === null || value === undefined || value === "") {
      return [];
    }

    if (typeof value === "object") return [value];

    const text = String(value).trim();
    if (!text) return [];

    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      return text
        .split(/\s*[;\n|]\s*/)
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }

  function firstText(...values) {
    for (const value of values) {
      const text = cleanText(value);
      if (text) return text;
    }
    return "";
  }

  function getCharacterId(character) {
    return firstText(
      character?.id,
      character?.person_id,
      character?.character_id
    );
  }

  function getCharacterName(character) {
    return firstText(character?.name, character?.full_name, "Chưa rõ danh tính");
  }

  function getAliases(character) {
    return parseList(character?.alias)
      .map((item) => {
        if (typeof item === "string") return item.trim();
        return firstText(item?.name, item?.alias, item?.value);
      })
      .filter(Boolean);
  }

  function getFactions(character) {
    const factions = parseList(character?.factions);

    return factions
      .map((item) => {
        if (typeof item === "string") return item.trim();
        return firstText(item?.name, item?.faction_name, item?.faction_id);
      })
      .filter(Boolean);
  }

  function getRole(character) {
    return firstText(character?.role, character?.titles, "Nhân vật lịch sử");
  }

  function getLifeYears(character) {
    const birth = cleanText(character?.birth_year);
    const death = cleanText(character?.death_year);

    if (!birth && !death) return "Chưa xác định niên đại";
    return `${birth || "?"} – ${death || "?"}`;
  }

  function getInitials(name) {
    const words = String(name || "").trim().split(/\s+/);
    if (!words.length) return "LS";

    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();

    return `${words[words.length - 2][0] || ""}${words[words.length - 1][0] || ""}`
      .toUpperCase();
  }

  function getPortrait(character) {
    return firstText(
      character?.portrait_url,
      character?.image_url,
      character?.image,
      character?.avatar,
      character?.photo_url
    );
  }

  function formatMultiline(value) {
    const text = cleanText(value);
    if (!text) return "";

    return escapeHTML(text)
      .replace(/\r\n/g, "\n")
      .replace(/\n{2,}/g, "</p><p>")
      .replace(/\n/g, "<br>");
  }

  function showLoading() {
    elements.loading?.classList.remove("d-none");
    elements.error?.classList.add("d-none");
    elements.empty?.classList.add("d-none");
    elements.grid?.classList.add("d-none");
    elements.pagination?.classList.add("d-none");
  }

  function hideLoading() {
    elements.loading?.classList.add("d-none");
  }

  function showError(message) {
    hideLoading();

    if (elements.errorMessage) {
      elements.errorMessage.textContent =
        message || "Không thể kết nối đến máy chủ.";
    }

    elements.error?.classList.remove("d-none");
    elements.grid?.classList.add("d-none");
    elements.empty?.classList.add("d-none");
    elements.pagination?.classList.add("d-none");
  }

  function showEmpty() {
    hideLoading();
    elements.error?.classList.add("d-none");
    elements.empty?.classList.remove("d-none");
    elements.grid?.classList.add("d-none");
    elements.pagination?.classList.add("d-none");
  }

  function showGrid() {
    hideLoading();
    elements.error?.classList.add("d-none");
    elements.empty?.classList.add("d-none");
    elements.grid?.classList.remove("d-none");
  }

  /* ---------------------------------------------------------
     API
  --------------------------------------------------------- */

  async function fetchJSON(url) {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`Máy chủ trả về lỗi HTTP ${response.status}`);
    }

    return response.json();
  }

  function extractCharacterArray(payload) {
    if (Array.isArray(payload)) return payload;

    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.characters)) return payload.characters;
    if (Array.isArray(payload?.results)) return payload.results;
    if (Array.isArray(payload?.items)) return payload.items;

    return [];
  }

  async function loadCharacters() {
    showLoading();

    try {
      const collected = [];
      let skip = 0;
      let expectedTotal = null;
      let pageCount = 0;

      // Backend phân trang; tải lần lượt đến hết total thay vì
      // chỉ lấy 150 hồ sơ đầu tiên rồi âm thầm bỏ phần còn lại.
      while (pageCount < 100) {
        const url = new URL(CHARACTERS_API, window.location.origin);
        url.searchParams.set("skip", String(skip));
        url.searchParams.set("limit", String(PAGE_FETCH_LIMIT));

        const payload = await fetchJSON(url.toString());
        const page = extractCharacterArray(payload);

        if (expectedTotal === null && Number.isFinite(Number(payload?.total))) {
          expectedTotal = Number(payload.total);
        }

        if (!page.length) break;

        collected.push(...page);
        skip += page.length;
        pageCount += 1;

        // Tương thích với backend cũ không trả total.
        if (expectedTotal === null && page.length < PAGE_FETCH_LIMIT) break;
        if (expectedTotal !== null && skip >= expectedTotal) break;
      }

      // Khử trùng lặp theo ID nghiệp vụ, nhưng vẫn giữ hồ sơ chưa có ID
      // để không tự ý loại bỏ dữ liệu nguồn.
      const seenIds = new Set();
      allCharacters = collected.filter(character => {
        const id = getCharacterId(character);
        if (!id) return true;
        if (seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      });

      populateFactionFilter();
      applyFilters();

    } catch (error) {
      console.error("[Characters] Load error:", error);
      showError(error.message);
    }
  }

  async function loadCharacterDetail(characterId) {
    const url = `${CHARACTERS_API}${encodeURIComponent(characterId)}`;
    const payload = await fetchJSON(url);

    if (payload?.data && !Array.isArray(payload.data)) {
      return payload.data;
    }

    if (payload?.character) return payload.character;

    if (payload?.id || payload?.name) return payload;

    throw new Error("Không tìm thấy dữ liệu hồ sơ nhân vật.");
  }

  const RELATION_LABELS_VI = {
    SIBLING_OF: "Anh chị em ruột với",
    PARENT_OF: "Cha mẹ của",
    CHILD_OF: "Con của",
    SPOUSE_OF: "Vợ/chồng của",
    MARRIED_TO: "Kết hôn với",
    TEACHER_OF: "Dạy học cho",
    STUDENT_OF: "Là học trò của",
    COMMANDS: "Chỉ huy",
    SERVES: "Phụng sự",
    ALLIED_WITH: "Liên minh với",
    OPPOSED_TO: "Đối địch với",
    NEGOTIATES_WITH: "Đàm phán với",
    SUCCESSOR_OF: "Kế tục",
    PARTICIPATED_IN: "Tham gia sự kiện",
    BELONGS_TO: "Thuộc về",
    RELATED_TO: "Có quan hệ với"
  };

  async function resolveRelationshipContext(character) {
    const raw = cleanText(character?.relationships_context);
    if (!raw) return character;

    const eventIds = [...new Set(raw.match(/\bEVT[_-]?\d+\b/gi) || [])];
    const sourceIds = [...new Set(raw.match(/\bSRC[_-]?\d+\b/gi) || [])];
    const replacements = new Map();

    const requests = [];
    sourceIds.forEach(id => {
      requests.push(
        window.ApiClient.get(`/api/sources/${encodeURIComponent(id)}`)
          .then(payload => {
            const source = payload?.data || payload;
            const title = firstText(source?.title, source?.name, source?.source_name);
            if (title) replacements.set(id.toUpperCase(), title);
          })
          .catch(error => console.warn("[Characters] Cannot resolve source title:", id, error))
      );
    });

    eventIds.forEach(id => {
      requests.push(
        window.ApiClient.get(`/api/events/${encodeURIComponent(id)}`)
          .then(payload => {
            const event = payload?.data || payload;
            const title = firstText(event?.event_name, event?.name, event?.title);
            if (title) replacements.set(id.toUpperCase(), title);
          })
          .catch(error => console.warn("[Characters] Cannot resolve event title:", id, error))
      );
    });

    await Promise.all(requests);

    let readable = raw;
    eventIds.forEach(id => {
      const prefixPattern = new RegExp(id + "\\s*[—–-]\\s*", "gi");
      readable = readable.replace(prefixPattern, "");
      if (readable.includes(id)) {
        readable = readable.replace(new RegExp(id, "gi"),
          replacements.get(id.toUpperCase()) || "Sự kiện chưa có tên trong dữ liệu");
      }
    });

    sourceIds.forEach(id => {
      readable = readable.replace(new RegExp(id, "gi"),
        replacements.get(id.toUpperCase()) || "Nguồn tư liệu chưa có tên trong danh mục");
    });

    Object.entries(RELATION_LABELS_VI).forEach(([code, label]) => {
      readable = readable.replace(new RegExp(code, "gi"), ` — ${label} — `);
    });

    readable = readable
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;:])/g, "$1")
      .trim();

    character.relationships_context = readable;
    return character;
  }

  async function resolveRelatedEventNames(character) {
    const rawEvents = getRelatedEvents(character);
    if (!rawEvents.length) return character;

    const resolved = await Promise.all(rawEvents.map(async item => {
      const normalized = normalizeEvent(item);
      if (!normalized.event_id || (normalized.event_name && normalized.event_name !== normalized.event_id)) {
        return item;
      }

      try {
        const payload = await fetchJSON(`${API_BASE}/api/events/${encodeURIComponent(normalized.event_id)}`);
        const detail = payload?.data || payload;
        return {
          ...normalized,
          event_name: firstText(detail?.event_name, detail?.name, detail?.title, "Sự kiện liên quan"),
          start_date: firstText(detail?.start_date, detail?.startDate, normalized.start_date)
        };
      } catch (error) {
        console.warn("[Characters] Cannot resolve related event:", normalized.event_id, error);
        return { ...normalized, event_name: "Sự kiện liên quan" };
      }
    }));

    character.related_events = resolved;
    return character;
  }

  /* ---------------------------------------------------------
     FACTION FILTER
  --------------------------------------------------------- */

  function populateFactionFilter() {
    if (!elements.factionFilter) return;

    const currentValue = elements.factionFilter.value;

    const factions = new Set();

    allCharacters.forEach((character) => {
      getFactions(character).forEach((faction) => factions.add(faction));
    });

    const sortedFactions = [...factions].sort((a, b) =>
      a.localeCompare(b, "vi")
    );

    elements.factionFilter.innerHTML =
      '<option value="">Tất cả phe phái</option>';

    sortedFactions.forEach((faction) => {
      const option = document.createElement("option");
      option.value = faction;
      option.textContent = faction;
      elements.factionFilter.appendChild(option);
    });

    if (sortedFactions.includes(currentValue)) {
      elements.factionFilter.value = currentValue;
    }
  }

  /* ---------------------------------------------------------
     SEARCH AND FILTER
  --------------------------------------------------------- */

  function matchesSearch(character, keyword) {
    if (!keyword) return true;

    const name = normalizeText(getCharacterName(character));
    const aliases = getAliases(character).map(normalizeText);

    const role = normalizeText(character?.role);
    const titles = normalizeText(character?.titles);
    const bio = normalizeText(character?.bio);
    const factions = getFactions(character).map(normalizeText);

    const searchable = [
      name,
      ...aliases,
      role,
      titles,
      bio,
      ...factions
    ];

    return searchable.some((item) => item.includes(keyword));
  }

  function getSearchPriority(character, keyword) {
    const name = normalizeText(getCharacterName(character));
    const aliases = getAliases(character).map(normalizeText);

    if (name === keyword) return 0;
    if (aliases.some((alias) => alias === keyword)) return 1;
    if (name.startsWith(keyword)) return 2;
    if (aliases.some((alias) => alias.startsWith(keyword))) return 3;
    return 4;
  }

  function applyFilters() {
    const keyword = normalizeText(currentKeyword);
    const faction = normalizeText(currentFaction);

    let result = allCharacters.filter((character) => {
      const keywordMatch = matchesSearch(character, keyword);

      const characterFactions = getFactions(character).map(normalizeText);
      const factionMatch =
        !faction || characterFactions.includes(faction);

      return keywordMatch && factionMatch;
    });

    /*
      Nếu tìm thấy tên chính xác hoặc bí danh chính xác,
      ưu tiên hiển thị kết quả chính xác trước.
    */
    if (keyword) {
      const exactMatches = result.filter((character) => {
        const name = normalizeText(getCharacterName(character));
        const aliases = getAliases(character).map(normalizeText);

        return name === keyword || aliases.includes(keyword);
      });

      if (exactMatches.length) {
        result = exactMatches;
      }

      result.sort((a, b) => {
        const priorityDiff =
          getSearchPriority(a, keyword) - getSearchPriority(b, keyword);

        if (priorityDiff !== 0) return priorityDiff;

        return getCharacterName(a).localeCompare(
          getCharacterName(b),
          "vi"
        );
      });
    }

    if (currentSort === "name_desc") {
      result.sort((a, b) =>
        getCharacterName(b).localeCompare(getCharacterName(a), "vi")
      );
    } else if (!keyword) {
      result.sort((a, b) =>
        getCharacterName(a).localeCompare(getCharacterName(b), "vi")
      );
    }

    filteredCharacters = result;
    currentPage = 1;

    renderCharacters();
  }

  /* ---------------------------------------------------------
     CHARACTER CARD
  --------------------------------------------------------- */

  function createCharacterCard(character) {
    const name = getCharacterName(character);
    const id = getCharacterId(character);
    const role = getRole(character);
    const years = getLifeYears(character);
    const factions = getFactions(character);
    const portrait = getPortrait(character);
    const bio = firstText(
      character?.bio,
      character?.historical_context,
      character?.rag_text
    );

    const factionHTML = factions.length
      ? factions.slice(0, 2).map((faction) => `
          <span class="character-card-tag">
            ${escapeHTML(faction)}
          </span>
        `).join("")
      : "";

    const portraitHTML = portrait
      ? `
        <img
          src="${escapeHTML(portrait)}"
          alt="${escapeHTML(name)}"
          class="character-card-image"
          loading="lazy"
          onerror="this.remove(); this.parentElement.classList.add('no-portrait');"
        >
      `
      : `
        <div class="character-card-placeholder">
          <span>${escapeHTML(getInitials(name))}</span>
          <small>CHÂN DUNG TƯ LIỆU</small>
        </div>
      `;

    return `
      <div class="col-xl-3 col-lg-4 col-md-6">
        <article class="character-card" data-character-id="${escapeHTML(id)}">
          <button
            type="button"
            class="character-card-button"
            data-open-character="${escapeHTML(id)}"
            aria-label="Xem hồ sơ ${escapeHTML(name)}"
          >
            <div class="character-card-visual">
              ${portraitHTML}
              <span class="character-card-index">
                ${escapeHTML(years)}
              </span>
              <span class="character-card-open">
                <i class="bi bi-arrow-up-right"></i>
              </span>
            </div>

            <div class="character-card-content">
              <div class="character-card-meta">
                <span>HỒ SƠ NHÂN VẬT</span>
                <span class="character-card-line"></span>
              </div>

              <h3>${escapeHTML(name)}</h3>
              <p class="character-card-role">${escapeHTML(role)}</p>

              <div class="character-card-tags">
                ${factionHTML}
              </div>

              <p class="character-card-description">
                ${escapeHTML(bio || "Khám phá hồ sơ và những dấu ấn lịch sử của nhân vật.")}
              </p>

              <span class="character-card-link">
                Khám phá hồ sơ
                <i class="bi bi-arrow-right"></i>
              </span>
            </div>
          </button>
        </article>
      </div>
    `;
  }

  /* ---------------------------------------------------------
     RENDER LIST
  --------------------------------------------------------- */

  function renderCharacters() {
    const total = filteredCharacters.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    if (currentPage > totalPages) currentPage = totalPages;

    if (elements.count) {
      elements.count.textContent =
        `Tìm thấy ${total} nhân vật trong tư liệu lịch sử`;
    }

    if (!total) {
      showEmpty();
      if (elements.count) {
        elements.count.textContent = "Không tìm thấy nhân vật phù hợp";
      }
      return;
    }

    showGrid();

    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = filteredCharacters.slice(start, start + PAGE_SIZE);

    elements.grid.innerHTML = pageItems
      .map(createCharacterCard)
      .join("");

    renderPagination(totalPages);
  }

  function renderPagination(totalPages) {
    if (!elements.pagination) return;

    if (totalPages <= 1) {
      elements.pagination.classList.add("d-none");
      return;
    }

    elements.pagination.classList.remove("d-none");

    if (elements.pageInfo) {
      elements.pageInfo.textContent = `${currentPage} / ${totalPages}`;
    }

    if (elements.prevPage) {
      elements.prevPage.disabled = currentPage <= 1;
    }

    if (elements.nextPage) {
      elements.nextPage.disabled = currentPage >= totalPages;
    }
  }

  /* ---------------------------------------------------------
     PROFILE SECTIONS
  --------------------------------------------------------- */

  function renderTextSection(title, content, icon, extraClass = "") {
    const text = cleanText(content);
    if (!text) return "";

    return `
      <section class="profile-section ${extraClass}">
        <div class="profile-section-heading">
          <span class="profile-section-icon">
            <i class="bi ${icon}"></i>
          </span>
          <div>
            <span class="profile-section-eyebrow">HỒ SƠ LỊCH SỬ</span>
            <h3>${escapeHTML(title)}</h3>
          </div>
        </div>

        <div class="profile-section-body">
          <p>${formatMultiline(text)}</p>
        </div>
      </section>
    `;
  }

  function renderActivitySection(character) {
    const military = cleanText(character?.military_activities);
    const political = cleanText(character?.political_activities);

    if (!military && !political) return "";

    return `
      <section class="profile-section profile-activities" id="profileActivities">
        <div class="profile-section-heading">
          <span class="profile-section-icon">
            <i class="bi bi-journal-richtext"></i>
          </span>
          <div>
            <span class="profile-section-eyebrow">CON ĐƯỜNG LỊCH SỬ</span>
            <h3>Hoạt động</h3>
            <p>Những hoạt động và vai trò của nhân vật trong bối cảnh đương thời.</p>
          </div>
        </div>

        <div class="profile-activity-grid">
          ${military ? `
            <article class="profile-activity-card military">
              <div class="profile-activity-card-heading">
                <span><i class="bi bi-shield"></i></span>
                <h4>Hoạt động quân sự</h4>
              </div>
              <div class="profile-section-body">
                <p>${formatMultiline(military)}</p>
              </div>
            </article>
          ` : ""}

          ${political ? `
            <article class="profile-activity-card political">
              <div class="profile-activity-card-heading">
                <span><i class="bi bi-bank"></i></span>
                <h4>Hoạt động chính trị</h4>
              </div>
              <div class="profile-section-body">
                <p>${formatMultiline(political)}</p>
              </div>
            </article>
          ` : ""}
        </div>
      </section>
    `;
  }

  /* ---------------------------------------------------------
     RELATIONSHIPS
  --------------------------------------------------------- */

  function normalizeRelationshipItems(character) {
    const candidates = [
      character?.relationships,
      character?.related_people,
      character?.relations,
      character?.family_relations
    ];

    for (const candidate of candidates) {
      const items = parseList(candidate);
      if (items.length) return items;
    }

    return [];
  }

  function renderRelationships(character) {
    const relationships = normalizeRelationshipItems(character);
    const context = cleanText(character?.relationships_context);
    const contextItems = context.split(/\\r?\\n+/).map(item => item.trim()).filter(Boolean);

    const personName = getCharacterName(character);
    const graphUrl = `../pages/knowledge-graph.html?person=${encodeURIComponent(personName)}`;

    let itemsHTML = "";

    if (relationships.length) {
      itemsHTML = relationships.map((item) => {
        if (typeof item === "string") {
          let readable = item;
          Object.entries(RELATION_LABELS_VI).forEach(([code, label]) => {
            readable = readable.replace(new RegExp(code, "gi"), label);
          });
          return `
            <div class="profile-network-item">
              <span class="profile-network-dot"></span>
              <span>${escapeHTML(readable)}</span>
            </div>
          `;
        }

        const name = firstText(
          item?.name,
          item?.person_name,
          item?.target_name,
          item?.related_person
        );

        const relationRaw = firstText(
          item?.relationship,
          item?.relation,
          item?.type,
          item?.description
        );
        const relation = RELATION_LABELS_VI[relationRaw.toUpperCase()] || relationRaw.replace(/_/g, " ");

        if (!name && !relation) return "";

        return `
          <div class="profile-network-item">
            <span class="profile-network-dot"></span>
            <div>
              ${name ? `<strong>${escapeHTML(name)}</strong>` : ""}
              ${relation ? `<span>${escapeHTML(relation)}</span>` : ""}
            </div>
          </div>
        `;
      }).join("");
    }

    return `
      <section class="profile-section profile-network" id="profileNetwork">
        <div class="profile-section-heading">
          <span class="profile-section-icon">
            <i class="bi bi-diagram-3"></i>
          </span>
          <div>
            <span class="profile-section-eyebrow">LIÊN KẾT NHÂN VẬT</span>
            <h3>Mạng lưới quan hệ</h3>
          </div>
        </div>

        ${contextItems.length ? `
          <div class="profile-network-context-list">
            ${contextItems.map(item => `
              <article class="profile-network-context-item">
                <span class="profile-network-dot"></span>
                <p>${escapeHTML(item)}</p>
              </article>
            `).join("")}
          </div>
        ` : ""}

        ${itemsHTML ? `
          <div class="profile-network-list">
            ${itemsHTML}
          </div>
        ` : `<p class="profile-section-body">Chưa có mô tả quan hệ dạng văn bản. Có thể mở sơ đồ để xem các kết nối đã lưu.</p>`}

        <div class="profile-relationship-visual">
          <div class="profile-graph-status" id="profileGraphStatus" role="status">Đang chuẩn bị sơ đồ quan hệ...</div>
          <div id="profile-relationship-graph" data-person-name="${escapeHTML(personName)}" aria-label="Sơ đồ quan hệ của ${escapeHTML(personName)}"></div>
          <div class="profile-graph-legend" aria-label="Chú giải sơ đồ">
            <span><i class="person"></i> Nhân vật</span>
            <span><i class="event"></i> Sự kiện</span>
            <span><i class="location"></i> Địa điểm</span>
            <span><i class="faction"></i> Phe phái</span>
            <span><i class="source"></i> Nguồn tư liệu</span>
          </div>
        </div>
        <a class="profile-timeline-link" href="${graphUrl}">
          Mở bản đồ tri thức tổng quan
          <i class="bi bi-arrow-up-right"></i>
        </a>
      </section>
    `;
  }

  /* ---------------------------------------------------------
     RELATED EVENTS
  --------------------------------------------------------- */

  function getRelatedEvents(character) {
    const candidates = [
      character?.related_events,
      character?.events,
      character?.related_event_ids
    ];

    for (const candidate of candidates) {
      const items = parseList(candidate);
      if (items.length) return items;
    }

    return [];
  }

  function normalizeEvent(item) {
    if (typeof item === "string" || typeof item === "number") {
      return {
        event_id: String(item),
        event_name: String(item),
        start_date: ""
      };
    }

    return {
      event_id: firstText(
        item?.event_id,
        item?.id,
        item?.eventId
      ),
      event_name: firstText(
        item?.event_name,
        item?.name,
        item?.title,
        item?.event
      ),
      start_date: firstText(
        item?.start_date,
        item?.startDate,
        item?.date,
        item?.year
      )
    };
  }

  function renderRelatedEvents(character) {
    const events = getRelatedEvents(character)
      .map(normalizeEvent)
      .filter((event) => event.event_id);

    if (!events.length) return "";

    const uniqueEvents = [];
    const seen = new Set();

    events.forEach((event) => {
      if (seen.has(event.event_id)) return;
      seen.add(event.event_id);
      uniqueEvents.push(event);
    });

    return `
      <section class="profile-section profile-events">
        <div class="profile-section-heading">
          <span class="profile-section-icon">
            <i class="bi bi-hourglass-split"></i>
          </span>
          <div>
            <span class="profile-section-eyebrow">DÒNG CHẢY LỊCH SỬ</span>
            <h3>Sự kiện liên quan</h3>
            <p>Những dấu mốc gắn với cuộc đời và hoạt động của nhân vật.</p>
          </div>
        </div>

        <div class="profile-event-list">
          ${uniqueEvents.map((event, index) => {
            const eventName = event.event_name || event.name || "Sự kiện liên quan";

            return `
              <a
                class="profile-event-item"
                href="timeline.html?eventId=${encodeURIComponent(event.event_id)}"
              >
                <span class="profile-event-number">
                  ${String(index + 1).padStart(2, "0")}
                </span>

                <span class="profile-event-content">
                  <strong>${escapeHTML(eventName)}</strong>
                  ${event.start_date
                    ? `<small>${escapeHTML(event.start_date)}</small>`
                    : `<small>Chưa xác định niên đại</small>`
                  }
                </span>

                <span class="profile-event-arrow">
                  <i class="bi bi-arrow-up-right"></i>
                </span>
              </a>
            `;
          }).join("")}
        </div>

        <a class="profile-timeline-link" href="timeline.html">
          Khám phá toàn bộ dòng thời gian
          <i class="bi bi-arrow-right"></i>
        </a>
      </section>
    `;
  }

  /* ---------------------------------------------------------
     SOURCES
  --------------------------------------------------------- */

  function getReadableSources(character) {
    const candidates = [
      character?.sources,
      character?.source_names,
      character?.source_titles,
      character?.references
    ];

    for (const candidate of candidates) {
      const items = parseList(candidate);

      const readable = items
        .map((item) => {
          if (typeof item === "string") return item.trim();

          return firstText(
            item?.title,
            item?.name,
            item?.source_name,
            item?.document_name,
            item?.reference
          );
        })
        .filter(Boolean)
        .filter((item) => !/^SRC[_-]?\d+$/i.test(item));

      if (readable.length) return [...new Set(readable)];
    }

    return [];
  }

  function renderSources(character) {
    const sources = getReadableSources(character);

    return `
      <section class="profile-section profile-sources">
        <div class="profile-section-heading">
          <span class="profile-section-icon">
            <i class="bi bi-book"></i>
          </span>
          <div>
            <span class="profile-section-eyebrow">TƯ LIỆU THAM KHẢO</span>
            <h3>Chú thích nguồn</h3>
          </div>
        </div>

        <ol class="profile-source-list">
          ${sources.length
            ? sources.map((source) => `<li>${escapeHTML(source)}</li>`).join("")
            : "<li>Chưa có nguồn tư liệu được liên kết với hồ sơ này trong dữ liệu hiện tại.</li>"
          }
        </ol>
      </section>
    `;
  }

  /* ---------------------------------------------------------
     HERO PROFILE
  --------------------------------------------------------- */

  function renderProfileHero(character) {
    const name = getCharacterName(character);
    const role = getRole(character);
    const years = getLifeYears(character);
    const aliases = getAliases(character);
    const factions = getFactions(character);
    const portrait = getPortrait(character);

    const dynasty = cleanText(character?.dynasty);
    const period = cleanText(character?.period);

    const aliasHTML = aliases.length
      ? `
        <div class="profile-aliases">
          <span class="profile-alias-label">Còn được biết đến với tên</span>
          <div class="profile-alias-list">
            ${aliases.map((alias) => `
              <span>${escapeHTML(alias)}</span>
            `).join("")}
          </div>
        </div>
      `
      : "";

    const imageHTML = portrait
      ? `
        <div class="profile-hero-portrait">
          <img
            src="${escapeHTML(portrait)}"
            alt="${escapeHTML(name)}"
            onerror="this.remove(); this.parentElement.classList.add('portrait-unavailable');"
          >
          <span class="profile-portrait-caption">
            TƯ LIỆU HÌNH ẢNH
          </span>
        </div>
      `
      : `
        <div class="profile-hero-portrait portrait-unavailable">
          <div class="profile-portrait-placeholder">
            <span>${escapeHTML(getInitials(name))}</span>
            <small>CHƯA CÓ ẢNH TƯ LIỆU</small>
          </div>
          <span class="profile-portrait-caption">
            HỒ SƠ LƯU TRỮ
          </span>
        </div>
      `;

    return `
      <header class="profile-hero">
        <div class="profile-hero-background"></div>

        <div class="profile-hero-inner">
          <div class="profile-hero-content">
            <span class="profile-hero-kicker">
              <span></span>
              HỒ SƠ NHÂN VẬT LỊCH SỬ
            </span>

            <h2>${escapeHTML(name)}</h2>

            <p class="profile-hero-role">${escapeHTML(role)}</p>

            <div class="profile-hero-years">
              <i class="bi bi-calendar3"></i>
              <span>${escapeHTML(years)}</span>
            </div>

            ${aliasHTML}

            <div class="profile-hero-tags">
              ${factions.map((faction) => `
                <span class="profile-hero-tag">
                  <i class="bi bi-flag"></i>
                  ${escapeHTML(faction)}
                </span>
              `).join("")}

              ${dynasty ? `
                <span class="profile-hero-tag secondary">
                  ${escapeHTML(dynasty)}
                </span>
              ` : ""}

              ${period ? `
                <span class="profile-hero-tag secondary">
                  ${escapeHTML(period)}
                </span>
              ` : ""}
            </div>
          </div>

          <div class="profile-hero-image-wrap">
            ${imageHTML}
            ${window.HistoryImageManager?.buttonMarkup("person", getCharacterId(character), name) || ""}
            ${portrait && character.image_source_url ? `<small class="history-image-credit">Ảnh: ${escapeHTML(character.image_author || "Chưa rõ tác giả")} · ${escapeHTML(character.image_license || "Chưa rõ giấy phép")} · <a href="${escapeHTML(character.image_source_url)}" target="_blank" rel="noopener noreferrer">Nguồn ảnh</a></small>` : ""}
          </div>
        </div>

        <div class="profile-hero-bottom">
          <span>TÂY SƠN SỬ KÝ</span>
          <span>HISTORICAL ARCHIVE</span>
        </div>
      </header>
    `;
  }

  /* ---------------------------------------------------------
     PROFILE NAVIGATION
  --------------------------------------------------------- */

  function renderProfileNavigation() {
    return `
      <nav class="profile-local-nav" aria-label="Điều hướng hồ sơ">
        <a href="#profileContext">Bối cảnh</a>
        <a href="#profileActivities">Hoạt động</a>
        <a href="#profileNetwork">Quan hệ</a>
        <a href="#profileAssessment">Dấu ấn</a>
        <a href="#profileSources">Nguồn tư liệu</a>
      </nav>
    `;
  }

  /* ---------------------------------------------------------
     FULL PROFILE
  --------------------------------------------------------- */

  function renderCharacterProfile(character) {
    const historicalContext = cleanText(character?.historical_context);
    const contributions = cleanText(character?.contributions);
    const assessment = cleanText(character?.historical_assessment);

    const contextHTML = historicalContext
      ? renderTextSection(
          "Bối cảnh lịch sử",
          historicalContext,
          "bi bi-map",
          "profile-context-section"
        ).replace(
          'class="profile-section profile-context-section"',
          'class="profile-section profile-context-section" id="profileContext"'
        )
      : "";

    const contributionsHTML = contributions
      ? renderTextSection(
          "Đóng góp lịch sử",
          contributions,
          "bi bi-award",
          "profile-contributions"
        )
      : "";

    const assessmentHTML = assessment
      ? renderTextSection(
          "Đánh giá lịch sử",
          assessment,
          "bi bi-journal-bookmark",
          "profile-assessment"
        ).replace(
          'class="profile-section profile-assessment"',
          'class="profile-section profile-assessment" id="profileAssessment"'
        )
      : "";

    const sections = [
      contextHTML,
      renderActivitySection(character),
      renderRelationships(character),
      renderRelatedEvents(character),
      contributionsHTML,
      assessmentHTML,
      renderSources(character)
    ].filter(Boolean);

    return `
      <article class="character-profile">
        ${renderProfileHero(character)}
        ${renderProfileNavigation()}

        <div class="profile-content">
          ${sections.length
            ? sections.join("")
            : `
              <div class="profile-no-data">
                <i class="bi bi-journal-text"></i>
                <h3>Hồ sơ đang được bổ sung</h3>
                <p>Thông tin chi tiết về nhân vật hiện chưa có trong cơ sở dữ liệu.</p>
              </div>
            `
          }
        </div>

        <footer class="profile-footer">
          <span>TƯ LIỆU LỊCH SỬ</span>
          <span>TIỀN – HẬU TÂY SƠN</span>
        </footer>
      </article>
    `;
  }

  /* ---------------------------------------------------------
     OPEN MODAL
  --------------------------------------------------------- */

  async function openCharacter(characterId) {
    if (!characterId) return;
    // Mỗi hồ sơ có URL riêng theo ID, không mở Bootstrap modal.
    window.location.href = `characters.html?id=${encodeURIComponent(characterId)}`;
  }

  async function loadCharacterProfilePage() {
    const params = new URLSearchParams(window.location.search);
    const characterId = (params.get("id") || params.get("personId") || "").trim();
    if (!characterId || !elements.profilePage || !elements.profileContent) return false;

    document.querySelector(".character-hero")?.classList.add("d-none");
    document.querySelector(".character-list-section")?.classList.add("d-none");
    elements.profilePage.classList.remove("d-none");
    elements.profileContent.innerHTML = '<div class="profile-loading"><div class="spinner-border" role="status"></div><p>Đang mở hồ sơ nhân vật...</p></div>';

    try {
      const character = await loadCharacterDetail(characterId);
      await resolveRelatedEventNames(character);
      await resolveRelationshipContext(character);
      document.title = `${getCharacterName(character)} | Hồ sơ nhân vật`;
      elements.profileContent.innerHTML = renderCharacterProfile(character);
      document.dispatchEvent(new CustomEvent("character:profile-loaded", {
        detail: { id: characterId, name: getCharacterName(character) }
      }));
      elements.profileContent.querySelectorAll(".profile-local-nav a").forEach(link => {
        link.addEventListener("click", event => {
          const id = link.getAttribute("href")?.slice(1);
          const target = id ? document.getElementById(id) : null;
          if (!target) return;
          event.preventDefault();
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          history.replaceState(null, "", `#${id}`);
        });
      });
    } catch (error) {
      console.error("[Characters] Detail error:", error);
      elements.profileContent.innerHTML = `<div class="profile-error"><i class="bi bi-exclamation-circle"></i><h3>Không thể tải hồ sơ</h3><p>${escapeHTML(error.message)}</p><button type="button" class="btn btn-outline-secondary" data-retry-character="${escapeHTML(characterId)}">Thử tải lại</button></div>`;
      elements.profileContent.querySelector("[data-retry-character]")?.addEventListener("click", loadCharacterProfilePage);
    }
    return true;
  }

  /* ---------------------------------------------------------
     EVENTS
  --------------------------------------------------------- */

  function bindEvents() {
    elements.searchForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      currentKeyword = elements.search?.value || "";
      applyFilters();
    });

    elements.search?.addEventListener("input", () => {
      if (!elements.search.value.trim()) {
        currentKeyword = "";
        applyFilters();
      }
    });

    elements.factionFilter?.addEventListener("change", () => {
      currentFaction = elements.factionFilter.value;
      applyFilters();
    });

    elements.sort?.addEventListener("change", () => {
      currentSort = elements.sort.value;
      applyFilters();
    });

    elements.reset?.addEventListener("click", () => {
      currentKeyword = "";
      currentFaction = "";
      currentSort = "name_asc";

      if (elements.search) elements.search.value = "";
      if (elements.factionFilter) elements.factionFilter.value = "";
      if (elements.sort) elements.sort.value = "name_asc";

      applyFilters();
    });

    elements.prevPage?.addEventListener("click", () => {
      if (currentPage <= 1) return;
      currentPage -= 1;
      renderCharacters();
      scrollToCharacterList();
    });

    elements.nextPage?.addEventListener("click", () => {
      const totalPages = Math.ceil(filteredCharacters.length / PAGE_SIZE);
      if (currentPage >= totalPages) return;
      currentPage += 1;
      renderCharacters();
      scrollToCharacterList();
    });

    elements.retry?.addEventListener("click", loadCharacters);

    elements.grid?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-open-character]");
      if (!button) return;

      openCharacter(button.dataset.openCharacter);
    });

    elements.modalBody?.addEventListener("click", (event) => {
      const retryButton = event.target.closest("[data-retry-character]");
      if (!retryButton) return;

      openCharacter(retryButton.dataset.retryCharacter);
    });
  }

  function scrollToCharacterList() {
    const section = document.querySelector(".character-list-section");
    if (!section) return;

    section.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  /* ---------------------------------------------------------
     INIT
  --------------------------------------------------------- */

  async function init() {
    bindEvents();
    const isProfilePage = await loadCharacterProfilePage();
    if (!isProfilePage) loadCharacters();
  }

  document.addEventListener("DOMContentLoaded", init);

})();