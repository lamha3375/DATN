document.addEventListener("DOMContentLoaded", () => {
  const $ = id => document.getElementById(id);
  const searchForm = $("siteSearch");
  const searchInput = $("searchInput");
  const searchType = $("homeSearchType");
  const searchMessage = $("searchMessage");
  const searchResults = $("homeSearchResults");
  const timelinePreview = $("timelinePreview");
  const characterPreview = $("characterPreview");
  const randomButton = $("homeRandomStory");
  const storyText = $("homeStoryText");

  const state = { events: [], characters: [], searchRequest: 0 };

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const eventId = item => String(item?.event_id ?? item?.id ?? "");
  const eventName = item => String(item?.event_name ?? item?.name ?? item?.title ?? "Sự kiện lịch sử");
  const eventDate = item => String(item?.start_date ?? item?.startDate ?? item?.year ?? "");
  const eventYear = item => {
    const match = eventDate(item).match(/\b\d{3,4}\b/);
    return match ? match[1] : "Chưa rõ năm";
  };
  const eventSummary = item => String(item?.description ?? item?.result ?? item?.significance ?? "").trim();
  const characterId = item => String(item?.id ?? item?.person_id ?? item?.character_id ?? "");
  const characterName = item => String(item?.name ?? item?.full_name ?? "Nhân vật lịch sử");
  const characterSummary = item => String(item?.bio ?? item?.biography ?? item?.role ?? "Hồ sơ nhân vật trong dữ liệu lịch sử.").trim();

  function collection(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.events)) return payload.events;
    if (Array.isArray(payload?.items)) return payload.items;
    if (Array.isArray(payload?.data?.data)) return payload.data.data;
    return [];
  }

  function typeOfResult(item) {
    const labels = Array.isArray(item?.labels) ? item.labels : [item?.labels];
    if (labels.some(label => ["Person", "NhanVat"].includes(label))) return "Person";
    if (labels.some(label => ["Event", "SuKien"].includes(label))) return "Event";
    if (labels.some(label => ["Location", "DiaDiem"].includes(label))) return "Location";
    return labels.find(Boolean) || "Entity";
  }

  function displayType(type) {
    return ({ Person: "Nhân vật", Event: "Sự kiện", Location: "Địa danh" })[type] || "Thực thể";
  }

  function openResult(item) {
    const type = typeOfResult(item);
    const props = item.properties || {};
    const id = String(item.business_id || props.id || props.person_id || props.event_id ||
      props.location_id || item.node_id || "");
    if (!id) {
      searchMessage.textContent = "Kết quả chưa có mã định danh để mở hồ sơ.";
      return;
    }
    if (type === "Person") window.location.href = `pages/characters.html?id=${encodeURIComponent(id)}`;
    else if (type === "Event") window.location.href = `pages/timeline.html?eventId=${encodeURIComponent(id)}`;
    else window.location.href = `pages/knowledge-graph.html?nodeId=${encodeURIComponent(item.node_id || id)}`;
  }

  function renderSearchResults(results) {
    if (!searchResults) return;
    searchResults.hidden = false;
    if (!results.length) {
      searchResults.innerHTML = '<p class="home-search-empty">Không tìm thấy kết quả phù hợp. Hãy thử tên khác hoặc đổi loại nội dung.</p>';
      return;
    }
    searchResults.innerHTML = results.map((item, index) => {
      const type = typeOfResult(item);
      const name = item.properties?.name || item.properties?.event_name ||
        item.properties?.title || item.properties?.full_name || "Chưa có tên";
      const subtitle = item.properties?.role || item.properties?.event_type ||
        item.properties?.location || "";
      return `<button type="button" class="home-search-result" data-result-index="${index}">
        <span class="home-search-result-type">${escapeHTML(displayType(type))}</span>
        <span class="home-search-result-copy"><strong>${escapeHTML(name)}</strong><small>${escapeHTML(subtitle)}</small></span>
        <i class="bi bi-arrow-up-right"></i>
      </button>`;
    }).join("");
    searchResults.querySelectorAll("[data-result-index]").forEach(button => {
      button.addEventListener("click", () => openResult(results[Number(button.dataset.resultIndex)]));
    });
  }

  function renderTimeline() {
    if (!timelinePreview) return;
    if (!state.events.length) {
      timelinePreview.innerHTML = '<p class="home-empty">Chưa có dấu mốc sự kiện được trả về từ API dòng thời gian. Kiểm tra phản hồi /api/timeline/.</p>';
      return;
    }
    timelinePreview.innerHTML = '<div class="timeline-line"></div>' + state.events.slice(0, 4).map(item => {
      const id = eventId(item);
      const year = eventYear(item);
      const title = eventName(item);
      const summary = eventSummary(item);
      const image = item.image_url || item.image || "";
      return `<a class="milestone home-milestone" href="pages/timeline.html?eventId=${encodeURIComponent(id)}">
        ${image ? `<img class="home-milestone-image" src="${escapeHTML(image)}" alt="" loading="lazy">` : ""}
        <span class="milestone-dot"></span><span class="milestone-year">${escapeHTML(year)}</span>
        <h3>${escapeHTML(title)}</h3>
        <p>${escapeHTML(summary || "Mở hồ sơ để xem diễn biến, kết quả và ý nghĩa của sự kiện.")}</p>
        <span class="home-card-link">Đọc hồ sơ <i class="bi bi-arrow-up-right"></i></span>
      </a>`;
    }).join("");
  }

  function renderCharacters() {
    if (!characterPreview) return;
    if (!state.characters.length) {
      characterPreview.innerHTML = '<div class="col-12"><p class="home-empty">Chưa có hồ sơ nhân vật được trả về từ API. Kiểm tra /api/characters/.</p></div>';
      return;
    }
    characterPreview.innerHTML = state.characters.slice(0, 3).map((item, index) => {
      const id = characterId(item);
      const name = characterName(item);
      const role = String(item?.role ?? item?.titles ?? "Nhân vật lịch sử");
      const summary = characterSummary(item);
      const aliases = Array.isArray(item?.alias) ? item.alias.join(" · ") : String(item?.alias ?? "");
      const portrait = item?.image_url || item?.portrait_url || item?.image || "";
      return `<div class="col-md-4">
        <article class="person-card home-person-card">
          <div class="person-portrait portrait-${["one","two","three"][index]}">
            ${portrait ? `<img src="${escapeHTML(portrait)}" alt="${escapeHTML(name)}" loading="lazy">` : "<span>HỒ SƠ NHÂN VẬT</span>"}
          </div>
          <div class="person-info">
            <span class="card-category">${escapeHTML(role.slice(0, 64))}</span>
            <h3>${escapeHTML(name)}</h3>
            <p>${escapeHTML(summary.slice(0, 190))}${summary.length > 190 ? "…" : ""}</p>
            ${aliases ? `<small class="home-alias">Tên gọi khác: ${escapeHTML(aliases)}</small>` : ""}
            <a href="pages/characters.html?id=${encodeURIComponent(id)}" class="text-link">Mở hồ sơ nhân vật <i class="bi bi-arrow-right"></i></a>
          </div>
        </article>
      </div>`;
    }).join("");
  }

  function showRandomStory() {
    if (!storyText) return;
    if (!state.events.length) {
      storyText.textContent = "Chưa có dữ liệu sự kiện để gợi ý. Hãy kiểm tra API dòng thời gian.";
      return;
    }
    const item = state.events[Math.floor(Math.random() * state.events.length)];
    const description = eventSummary(item);
    storyText.textContent = `${eventYear(item)} · ${eventName(item)}. ${description || "Mở hồ sơ để xem diễn biến và các nhân vật liên quan."}`;
    if (randomButton) {
      randomButton.dataset.eventId = eventId(item);
      randomButton.innerHTML = 'Mở câu chuyện <i class="bi bi-arrow-up-right ms-2"></i>';
    }
  }

  async function loadHomepageData() {
    if (!window.ApiClient) return;
    const [timelineResult, eventsFallback, charactersResult] = await Promise.allSettled([
      window.ApiClient.get("/api/timeline/", { limit: 500 }),
      window.ApiClient.get("/api/events/", { skip: 0, limit: 100 }),
      window.ApiClient.get("/api/characters/", { skip: 0, limit: 30 })
    ]);

    const timelineEvents = timelineResult.status === "fulfilled"
      ? collection(timelineResult.value)
      : [];
    const fallbackEvents = eventsFallback.status === "fulfilled"
      ? collection(eventsFallback.value)
      : [];
    const eventItems = timelineEvents.length ? timelineEvents : fallbackEvents;

    if (eventItems.length) {
      state.events = eventItems.filter(item => eventId(item))
        .sort((a, b) => eventDate(a).localeCompare(eventDate(b), "vi"));
      renderTimeline();
    } else {
      console.error("[Homepage] Timeline API:", timelineResult.status === "rejected" ? timelineResult.reason : "Không có sự kiện");
      console.error("[Homepage] Events API:", eventsFallback.status === "rejected" ? eventsFallback.reason : "Không có sự kiện");
      if (timelinePreview) timelinePreview.innerHTML = '<p class="home-empty">Không tải được dữ liệu sự kiện từ cả API dòng thời gian và API danh sách sự kiện. Kiểm tra lỗi trong Network.</p>';
    }

    let characterItems = charactersResult.status === "fulfilled"
      ? collection(charactersResult.value)
      : [];
    if (!characterItems.length) {
      try {
        const graphFallback = await window.ApiClient.get("/api/graph/", { limit: 500 });
        characterItems = (graphFallback?.nodes || [])
          .filter(node => (node.labels || []).some(label => ["Person", "NhanVat"].includes(label)))
          .map(node => ({
            ...(node.properties || {}),
            id: node.business_id || node.properties?.id || node.properties?.person_id,
            name: node.properties?.name || node.properties?.full_name
          }));
      } catch (fallbackError) {
        console.error("[Homepage] Graph fallback failed:", fallbackError);
      }
    }

    if (characterItems.length) {
      state.characters = characterItems.filter(item => characterId(item));
      renderCharacters();
    } else {
      console.error("[Homepage] Không tải được nhân vật:", charactersResult.status === "rejected" ? charactersResult.reason : "Không có hồ sơ");
      if (characterPreview) characterPreview.innerHTML = '<div class="col-12"><p class="home-empty">Không tải được hồ sơ nhân vật từ API nhân vật hoặc bản đồ tri thức. Kiểm tra /api/characters/ và /api/graph/.</p></div>';
    }

    if (storyText && state.events.length) {
      storyText.textContent = "Chọn gợi ý để nhận một dấu mốc bất kỳ từ kho dữ liệu lịch sử.";
    }
  }

  searchForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const keyword = searchInput?.value.trim() || "";
    if (!keyword) {
      searchMessage.textContent = "Hãy nhập tên nhân vật, sự kiện hoặc địa danh.";
      searchInput?.focus();
      return;
    }
    const requestId = ++state.searchRequest;
    const type = searchType?.value || "";
    searchMessage.textContent = "Đang tìm trong đồ thị tri thức...";
    if (searchResults) { searchResults.hidden = true; searchResults.innerHTML = ""; }
    try {
      const response = await window.ApiClient.get("/api/graph/search", {
        keyword, limit: 20, ...(type ? { entity_type: type } : {})
      });
      if (requestId !== state.searchRequest) return;
      const results = Array.isArray(response?.results) ? response.results : [];
      renderSearchResults(results);
      searchMessage.textContent = results.length
        ? `Tìm thấy ${results.length} kết quả. Chọn đúng loại thực thể để mở hồ sơ.`
        : `Chưa tìm thấy “${keyword}”. Thử tên gọi khác hoặc đổi bộ lọc.`;
    } catch (error) {
      console.error("[Homepage] Search failed:", error);
      searchMessage.textContent = error.message || "Không thể tìm kiếm lúc này.";
    }
  });

  randomButton?.addEventListener("click", () => {
    const id = randomButton.dataset.eventId;
    if (id) {
      window.location.href = `pages/timeline.html?eventId=${encodeURIComponent(id)}`;
    } else {
      showRandomStory();
    }
  });

  loadHomepageData();
});
