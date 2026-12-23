document.addEventListener("DOMContentLoaded", () => {
  const searchForm = document.getElementById("siteSearch");
  const searchInput = document.getElementById("searchInput");
  const searchMessage = document.getElementById("searchMessage");
  const timelinePreview = document.getElementById("timelinePreview");
  const characterPreview = document.getElementById("characterPreview");
  const randomButton = document.getElementById("homeRandomStory");
  const storyText = document.getElementById("homeStoryText");

  const state = { events: [], characters: [] };

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const eventId = item => String(item?.event_id ?? item?.id ?? "");
  const eventName = item => String(item?.event_name ?? item?.name ?? item?.title ?? "Sự kiện lịch sử");
  const eventDate = item => String(item?.start_date ?? item?.startDate ?? item?.year ?? "");
  const eventYear = item => {
    const match = eventDate(item).match(/(?:^|\D)((?:1[0-9])\d{2})(?:\D|$)/);
    return match ? match[1] : "Chưa rõ năm";
  };
  const eventSummary = item => String(item?.description ?? item?.result ?? item?.significance ?? "").trim();
  const characterId = item => String(item?.id ?? item?.person_id ?? item?.character_id ?? "");
  const characterName = item => String(item?.name ?? item?.full_name ?? "Nhân vật lịch sử");
  const characterSummary = item => String(item?.bio ?? item?.biography ?? item?.role ?? "Hồ sơ nhân vật trong dữ liệu lịch sử.").trim();

  function renderTimeline() {
    if (!timelinePreview) return;
    if (!state.events.length) {
      timelinePreview.innerHTML = '<p class="home-empty">Chưa tải được các dấu mốc từ cơ sở dữ liệu. Bạn vẫn có thể mở trang dòng thời gian để thử lại.</p>';
      return;
    }
    timelinePreview.innerHTML = '<div class="timeline-line"></div>' + state.events.slice(0, 4).map(item => {
      const id = eventId(item);
      const year = eventYear(item);
      const title = eventName(item);
      const summary = eventSummary(item);
      return `<a class="milestone home-milestone" href="pages/timeline.html?eventId=${encodeURIComponent(id)}">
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
      characterPreview.innerHTML = '<div class="col-12"><p class="home-empty">Chưa tải được hồ sơ nhân vật từ Neo4j. Hãy mở danh sách nhân vật để thử lại.</p></div>';
      return;
    }
    characterPreview.innerHTML = state.characters.slice(0, 3).map((item, index) => {
      const id = characterId(item);
      const name = characterName(item);
      const role = String(item?.role ?? item?.titles ?? "Nhân vật lịch sử");
      const summary = characterSummary(item);
      const aliases = Array.isArray(item?.alias) ? item.alias.join(" · ") : String(item?.alias ?? "");
      return `<div class="col-md-4">
        <article class="person-card home-person-card">
          <div class="person-portrait portrait-${["one","two","three"][index]}"><span>HỒ SƠ NHÂN VẬT</span></div>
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
      storyText.textContent = "Dữ liệu sự kiện chưa tải được. Hãy thử làm mới trang sau khi Backend hoạt động.";
      return;
    }
    const item = state.events[Math.floor(Math.random() * state.events.length)];
    const description = eventSummary(item);
    storyText.textContent = `${eventYear(item)} · ${eventName(item)}. ${description || "Một dấu mốc đang được lưu trong đồ thị tri thức. Mở hồ sơ để lần theo các nhân vật và mối liên hệ liên quan."}`;
    if (randomButton) {
      randomButton.dataset.eventId = eventId(item);
      randomButton.innerHTML = 'Mở câu chuyện <i class="bi bi-arrow-up-right ms-2"></i>';
    }
  }

  async function loadHomepageData() {
    if (!window.ApiClient) return;
    const [eventsResult, charactersResult] = await Promise.allSettled([
      window.ApiClient.get("/api/events/", { skip: 0, limit: 100 }),
      window.ApiClient.get("/api/characters/", { skip: 0, limit: 30 })
    ]);

    if (eventsResult.status === "fulfilled") {
      const payload = eventsResult.value?.data ?? eventsResult.value;
      state.events = (Array.isArray(payload?.data) ? payload.data : [])
        .filter(item => eventId(item))
        .sort((a, b) => eventDate(a).localeCompare(eventDate(b), "vi"));
      renderTimeline();
    } else if (timelinePreview) {
      timelinePreview.innerHTML = '<p class="home-empty">Không thể kết nối dữ liệu sự kiện. Kiểm tra Backend rồi tải lại trang.</p>';
    }

    if (charactersResult.status === "fulfilled") {
      const payload = charactersResult.value?.data ?? charactersResult.value;
      state.characters = Array.isArray(payload?.data) ? payload.data : [];
      renderCharacters();
    } else if (characterPreview) {
      characterPreview.innerHTML = '<div class="col-12"><p class="home-empty">Không thể kết nối dữ liệu nhân vật. Kiểm tra Backend rồi tải lại trang.</p></div>';
    }

    if (storyText && state.events.length) {
      storyText.textContent = "Không cần biết trước nên bắt đầu ở đâu. Hãy chọn một dấu mốc bất kỳ, rồi lần theo nhân vật, địa điểm và những sự kiện nối tiếp.";
    }
  }

  if (searchForm && searchInput && searchMessage) {
    searchForm.addEventListener("submit", async event => {
      event.preventDefault();
      const keyword = searchInput.value.trim();
      if (!keyword) {
        searchMessage.textContent = "Hãy nhập tên nhân vật, sự kiện hoặc địa danh bạn muốn tìm.";
        searchInput.focus();
        return;
      }
      searchMessage.textContent = "Đang tìm trong đồ thị tri thức...";
      try {
        const response = await window.ApiClient.get("/api/graph/search", { keyword, limit: 10 });
        const results = Array.isArray(response?.results) ? response.results : [];
        if (!results.length) {
          searchMessage.textContent = `Chưa tìm thấy “${keyword}”. Thử một tên gọi khác hoặc từ khóa ngắn hơn.`;
          return;
        }
        const first = results[0];
        const labels = Array.isArray(first.labels) ? first.labels : [first.labels];
        const type = labels[0] || "";
        const id = first.business_id || first.properties?.id || first.properties?.person_id ||
          first.properties?.event_id || first.node_id;
        if (type === "Person" || type === "NhanVat") {
          window.location.href = `pages/characters.html?id=${encodeURIComponent(id)}`;
        } else if (type === "Event" || type === "SuKien") {
          window.location.href = `pages/timeline.html?eventId=${encodeURIComponent(id)}`;
        } else {
          window.location.href = `pages/knowledge-graph.html?nodeId=${encodeURIComponent(first.node_id || id)}`;
        }
      } catch (error) {
        searchMessage.textContent = error.message || "Không thể tìm kiếm lúc này.";
      }
    });
  }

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
