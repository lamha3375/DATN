document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_KEY = "tay-son-su-ky.discovery-progress.v1";

  // Hồ sơ mẫu được xây dựng từ EVT_001 và các dòng ánh xạ trong CSV/Event_Sources.csv.
  // Nội dung dẫn chuyện được ghi rõ là mô phỏng, không phải thư lịch sử nguyên gốc.
  const missions = [{
    id: "mission-origin-1771",
    eventId: "EVT_001",
    title: "Hồ sơ 01 — Dấu vết khởi nghĩa",
    sources: [
      { id: "SRC_001", title: "Lịch sử Việt Nam - Tập 4: Từ thế kỷ XVII đến thế kỷ XVIII", author: "Trần Thị Vinh (Chủ biên), Đỗ Đức Hùng, Trương Thị Yến, Nguyễn Thị Phương Chi", pages: "tr. 331, 335, 391" },
      { id: "SRC_002", title: "QUANG TRUNG – ANH HÙNG DÂN TỘC (1788-1792)", author: "Hoa Bằng", pages: "tr. 27-28" },
      { id: "SRC_003", title: "Đại Nam thực lực - Tập một", author: "Quốc sử quán triều Nguyễn (Biên soạn), Nguyễn Ngọc Tỉnh (Phiên dịch), Đào Duy Anh (Hiệu đính)", pages: "tr. 177-178" },
      { id: "SRC_004", title: "Quốc-Văn Đời Tây-Sơn", author: "Sơn-tùng Hoàng Thúc-Trâm", pages: "tr. 144, 14, 53" },
      { id: "SRC_005", title: "Khâm Định Việt Sử Thông Giám Cương Mục - Chính Biên - Quyển XLV", author: "Quốc sử quán triều Nguyễn", pages: "Quyển XLIV, tr. 935-937" },
      { id: "SRC_006", title: "Khâm Định Việt Sử Thông Giám Cương Mục - Chính Biên - Quyển XLVI", author: "Quốc sử quán triều Nguyễn", pages: "Quyển XLIV, tr. 935-937" }
    ],
    sourceEvidence: "Năm 1771, ba anh em nhà Tây Sơn dựng cờ khởi nghĩa và lập căn cứ ở Tây Sơn Thượng đạo."
  }];

  const state = {
    events: [],
    availableMissions: [],
    progress: loadProgress(),
    selectedEventId: null
  };

  const $ = (id) => document.getElementById(id);

  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        missions: Array.isArray(saved.missions) ? saved.missions : [],
        visited: Array.isArray(saved.visited) ? saved.visited : [],
        caseStage: Number.isInteger(saved.caseStage) ? Math.min(4, Math.max(0, saved.caseStage)) : 0
      };
    } catch {
      return { missions: [], visited: [], caseStage: 0 };
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch (error) {
      console.warn("[Discovery] Không thể lưu tiến độ:", error);
    }
    updateProgressViews();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function eventId(event) {
    return String(event?.id ?? event?.event_id ?? event?.eventId ?? "");
  }

  function eventName(event) {
    return event?.name ?? event?.event_name ?? "Sự kiện lịch sử";
  }

  function eventYear(event) {
    const value = String(event?.startDate ?? event?.start_date ?? event?.year ?? "");
    const match = value.match(/^(17|18)\d{2}/);
    return match ? match[0] : "Chưa rõ năm";
  }

  function eventDescription(event) {
    return event?.description ?? event?.rag_text ?? "Chưa có phần diễn biến được cập nhật.";
  }

  function flattenTimeline(response) {
    const groups = Array.isArray(response?.data) ? response.data : [];
    return groups.flatMap(group =>
      Array.isArray(group?.events)
        ? group.events.map(event => ({ ...event, _timelineYear: group.year }))
        : []
    );
  }

  async function loadEvents() {
    const response = await window.ApiClient.get("/api/timeline/");
    state.events = flattenTimeline(response)
      .filter(event => {
        const year = Number(eventYear(event));
        return year >= 1771 && year <= 1802;
      })
      .sort((a, b) => {
        const yearDiff = Number(eventYear(a)) - Number(eventYear(b));
        if (yearDiff !== 0) return yearDiff;
        return String(a.startDate ?? a.start_date ?? "").localeCompare(
          String(b.startDate ?? b.start_date ?? "")
        );
      });

    const ids = new Set(state.events.map(eventId));
    state.availableMissions = missions.filter(mission => ids.has(mission.eventId));
    renderMissions();
    renderJournalList();
    updateProgressViews();

    if (state.events.length) {
      selectJournalEvent(eventId(state.events[0]));
    } else {
      $("journalDetail").innerHTML = '<div class="discovery-empty">Chưa có sự kiện phù hợp trong dữ liệu Neo4j.</div>';
    }
  }

  function renderMissions() {
    const list = $("missionList");
    const mission = state.availableMissions[0];
    if (!mission) {
      list.innerHTML = '<div class="discovery-empty">Không tìm thấy sự kiện EVT_001 trong dữ liệu Neo4j. Hồ sơ này cần sự kiện gốc để hiển thị đúng căn cứ lịch sử.</div>';
      return;
    }

    const event = state.events.find(item => eventId(item) === mission.eventId);
    const stage = state.progress.caseStage || 0;
    const completed = state.progress.missions.includes(mission.id);
    const description = event?.description || "Dữ liệu sự kiện hiện chưa có phần mô tả.";
    const result = event?.result || "Dữ liệu hiện chưa có thông tin kết quả.";
    const significance = event?.significance || "Dữ liệu hiện chưa có thông tin ý nghĩa lịch sử.";
    const location = event?.location || event?.place || "Tây Sơn Thượng đạo";
    const actors = ["Nguyễn Nhạc", "Nguyễn Huệ", "Nguyễn Lữ"];
    const steps = ["Tiếp nhận hồ sơ", "Đọc dấu vết sử liệu", "Kết nối dữ kiện", "Xác định mốc thời gian", "Kết luận hồ sơ"];

    let body = "";
    if (completed || stage === 4) {
      body = `
        <div class="case-conclusion">
          <span class="case-eyebrow">KẾT LUẬN HỒ SƠ</span>
          <h3>${escapeHTML(eventName(event))}</h3>
          <p>${escapeHTML(description)}</p>
          <div class="case-fact-grid">
            <div><small>Kết quả được ghi nhận</small><p>${escapeHTML(result)}</p></div>
            <div><small>Ý nghĩa lịch sử</small><p>${escapeHTML(significance)}</p></div>
          </div>
          <p class="case-source-note">Kết luận được tổng hợp từ dữ liệu sự kiện ${escapeHTML(mission.eventId)}. Các trang nguồn được liệt kê trong hồ sơ là thông tin ánh xạ của bộ dữ liệu, không thay thế việc đối chiếu bản PDF gốc.</p>
          <a class="case-related-link" href="knowledge-graph.html">Tiếp tục khám phá Bản đồ tri thức</a>
        </div>`;
    } else if (stage === 0) {
      body = `
        <div class="case-letter">
          <div class="case-letter-meta">PHIẾU DẪN NHẬP · TƯ LIỆU MÔ PHỎNG</div>
          <h3>Một phong trào bắt đầu từ đâu?</h3>
          <p>Trong kho tư liệu về giai đoạn 1771–1802, một hồ sơ ghi lại dấu mốc mở đầu của phong trào Tây Sơn. Nhưng để hiểu sự kiện này, chỉ nhớ một năm là chưa đủ: cần xác định những người khởi xướng, địa điểm được nhắc đến và ý nghĩa của dấu mốc ấy.</p>
          <p>Hãy đọc dữ liệu sự kiện, lần theo các nguồn được ánh xạ, rồi tự kết nối những thông tin còn rời rạc.</p>
          <div class="case-letter-question">Câu hỏi trung tâm: Những dữ kiện nào giúp xác định sự khởi đầu của phong trào Tây Sơn?</div>
          <p class="case-disclaimer">Đây là lời dẫn được biên soạn cho hoạt động học tập, không phải thư hoặc lời kể có thật của nhân vật lịch sử.</p>
          <button type="button" class="case-primary-btn" data-case-action="next">Mở hồ sơ tư liệu</button>
        </div>`;
    } else if (stage === 1) {
      body = `
        <div class="case-stage-content">
          <h3>Đọc dấu vết sử liệu</h3>
          <p class="case-instruction">Bộ dữ liệu hiện ánh xạ sự kiện EVT_001 với sáu mã nguồn. Đây là thông tin thư mục được ghi trong CSV, chưa phải sáu trích đoạn độc lập đã được kiểm chứng.</p>
          <blockquote class="case-quote">${escapeHTML(mission.sourceEvidence)}</blockquote>
          <div class="case-source-list">
            ${mission.sources.map((source,index)=>`
              <article class="case-source-row">
                <span class="case-source-index">0${index+1}</span>
                <div><strong>${escapeHTML(source.title)}</strong><small>${escapeHTML(source.author)}</small><small>${escapeHTML(source.pages)} · Mã nguồn: ${escapeHTML(source.id)}</small></div>
              </article>`).join("")}
          </div>
          <p class="case-disclaimer">Lưu ý kiểm chứng: sáu dòng ánh xạ hiện lặp lại cùng một câu tóm tắt. Tên một số tài liệu và số trang cũng có dấu hiệu không thống nhất (đặc biệt SRC_005/SRC_006). Không trích dẫn như nguyên văn hoặc coi trang đã xác thực cho đến khi mở PDF gốc.</p>
          <button type="button" class="case-primary-btn" data-case-action="next">Đã xem thông tin nguồn</button>
        </div>`;
    } else if (stage === 2) {
      body = `
        <div class="case-stage-content">
          <h3>Kết nối những dữ kiện còn rời rạc</h3>
          <p class="case-instruction">Theo mô tả của sự kiện trong dữ liệu, hãy chọn đúng ba anh em được nhắc đến và xác định căn cứ ban đầu.</p>
          <div class="case-question-block">
            <strong>1. Những nhân vật nào cùng dấy binh khởi nghĩa?</strong>
            <div class="case-option-grid">
              ${["Nguyễn Nhạc","Nguyễn Huệ","Nguyễn Lữ","Hồ Phi Phúc","Trương Phúc Loan"].map(name=>`
                <label class="case-option"><input type="checkbox" name="caseActors" value="${escapeHTML(name)}"><span>${escapeHTML(name)}</span></label>`).join("")}
            </div>
          </div>
          <div class="case-question-block">
            <strong>2. Địa điểm căn cứ được nêu trong hồ sơ là?</strong>
            <div class="case-option-grid case-location-options">
              ${["Tây Sơn Thượng đạo","Thành Quy Nhơn","Phú Xuân","Gia Định"].map(name=>`
                <label class="case-option"><input type="radio" name="caseLocation" value="${escapeHTML(name)}"><span>${escapeHTML(name)}</span></label>`).join("")}
            </div>
          </div>
          <p id="caseStageFeedback" class="case-stage-feedback" aria-live="polite"></p>
          <button type="button" class="case-primary-btn" data-case-action="check-connections">Đối chiếu kết nối</button>
        </div>`;
    } else {
      body = `
        <div class="case-stage-content">
          <h3>Xác định mốc thời gian</h3>
          <p class="case-instruction">Bạn đã xác định được nhóm nhân vật và địa điểm. Bây giờ hãy đối chiếu mốc năm mở đầu được ghi nhận trong sự kiện.</p>
          <div class="case-year-question">
            <strong>Phong trào Tây Sơn bùng nổ vào năm nào?</strong>
            <div class="case-year-options">
              ${["1769","1771","1773","1775"].map(year=>`
                <button type="button" class="case-year-option" data-case-year="${year}">${year}</button>`).join("")}
            </div>
          </div>
          <p id="caseStageFeedback" class="case-stage-feedback" aria-live="polite"></p>
          <p class="case-disclaimer">Đáp án được đối chiếu với thuộc tính thời gian và bằng chứng của EVT_001 trong bộ dữ liệu sự kiện.</p>
        </div>`;
    }

    list.innerHTML = `
      <article class="case-file">
        <header class="case-file-header">
          <div><span class="case-eyebrow">HỒ SƠ KHÁM PHÁ · 01 / 01</span><h3>${escapeHTML(mission.title)}</h3><p>${escapeHTML(eventName(event))} · ${escapeHTML(eventYear(event))}</p></div>
          <span class="case-file-status">${completed ? "Đã hoàn tất" : "Đang mở"}</span>
        </header>
        <nav class="case-stepper" aria-label="Tiến trình hồ sơ">
          ${steps.map((label,index)=>`<div class="case-step ${index===stage?"current":index<stage||completed?"done":""}"><span>0${index+1}</span><small>${label}</small></div>`).join("")}
        </nav>
        <div class="case-reading-slot">${window.DOSSIER_CONTENT?.origin1771?.readingHtml || ""}</div><div class="case-file-body">${body}</div>
      </article>`;
  }

  function advanceCase() {
    state.progress.caseStage = Math.min(4, (state.progress.caseStage || 0) + 1);
    saveProgress();
    renderMissions();
  }

  function completeCase() {
    const mission = state.availableMissions[0];
    if (!mission) return;
    if (!state.progress.missions.includes(mission.id)) state.progress.missions.push(mission.id);
    state.progress.caseStage = 4;
    saveProgress();
    renderMissions();
  }

  function handleCaseAction(action) {
    if (action === "next") {
      advanceCase();
      return;
    }
    if (action === "check-connections") {
      const selectedActors = [...document.querySelectorAll('input[name="caseActors"]:checked')].map(input=>input.value).sort();
      const expectedActors = ["Nguyễn Huệ","Nguyễn Lữ","Nguyễn Nhạc"].sort();
      const selectedLocation = document.querySelector('input[name="caseLocation"]:checked')?.value;
      const feedback = $("caseStageFeedback");
      if (JSON.stringify(selectedActors) !== JSON.stringify(expectedActors) || selectedLocation !== "Tây Sơn Thượng đạo") {
        feedback.textContent = "Các dữ kiện chưa khớp hoàn toàn với mô tả sự kiện. Hãy kiểm tra lại danh sách nhân vật và địa điểm trong phần hồ sơ.";
        feedback.classList.add("is-error");
        return;
      }
      advanceCase();
    }
  }

  function handleCaseYear(year) {
    const feedback = $("caseStageFeedback");
    if (year !== "1771") {
      feedback.textContent = "Mốc thời gian chưa chính xác. Hãy quay lại phần bằng chứng và kiểm tra năm được ghi trong sự kiện.";
      feedback.classList.add("is-error");
      return;
    }
    completeCase();
  }

  function renderJournalList() {
    const list = $("journalChapterList");
    if (!state.events.length) {
      list.innerHTML = '<div class="discovery-empty">Chưa có dữ liệu sự kiện từ Backend.</div>';
      return;
    }

    const keyword = $("journalSearch").value.trim().toLocaleLowerCase("vi");
    const filtered = state.events.filter(event => {
      const haystack = (eventName(event) + " " + eventYear(event)).toLocaleLowerCase("vi");
      return haystack.includes(keyword);
    });

    if (!filtered.length) {
      list.innerHTML = '<div class="discovery-empty">Không tìm thấy dấu mốc phù hợp.</div>';
      return;
    }

    list.innerHTML = filtered.map(event => {
      const id = eventId(event);
      const visited = state.progress.visited.includes(id);
      return `
        <button type="button" class="journal-chapter ${id === state.selectedEventId ? "active" : ""}" data-journal-event="${escapeHTML(id)}">
          <strong>${escapeHTML(eventName(event))}</strong>
          <small>${escapeHTML(eventYear(event))} · ${visited ? "Đã đọc" : "Chưa đọc"}</small>
        </button>`;
    }).join("");
  }

  function selectJournalEvent(id) {
    const event = state.events.find(item => eventId(item) === id);
    if (!event) return;

    state.selectedEventId = id;
    const visited = state.progress.visited.includes(id);
    const significance = event.significance ?? "Chưa có thông tin ý nghĩa lịch sử.";
    const period = event.period ?? "Triều Tây Sơn (1771–1802)";

    $("journalDetail").innerHTML = `
      <span class="journal-detail-year">${escapeHTML(eventYear(event))} · ${escapeHTML(event.eventType ?? event.event_type ?? "SỰ KIỆN LỊCH SỬ")}</span>
      <h3>${escapeHTML(eventName(event))}</h3>
      <h4>Giai đoạn</h4>
      <p>${escapeHTML(period)}</p>
      <h4>Khái quát và ý nghĩa lịch sử</h4>
      <p>${escapeHTML(significance)}</p>
      <div class="journal-detail-actions">
        <button type="button" id="previousChapter" ${state.events.findIndex(item => eventId(item) === id) <= 0 ? "disabled" : ""}>Dấu mốc trước</button>
        <button type="button" id="markJournalRead" ${visited ? "disabled" : ""}>${visited ? "Đã ghi nhận đã đọc" : "Đánh dấu đã đọc"}</button>
        <button type="button" id="nextChapter" ${state.events.findIndex(item => eventId(item) === id) >= state.events.length - 1 ? "disabled" : ""}>Dấu mốc tiếp theo</button>
      </div>`;

    renderJournalList();
    $("journalProgress").textContent = String(state.progress.visited.length);
    $("previousChapter")?.addEventListener("click", () => moveJournal(-1));
    $("nextChapter")?.addEventListener("click", () => moveJournal(1));
    $("markJournalRead")?.addEventListener("click", () => {
      if (!state.progress.visited.includes(id)) {
        state.progress.visited.push(id);
        saveProgress();
        selectJournalEvent(id);
      }
    });
  }

  function moveJournal(direction) {
    const index = state.events.findIndex(item => eventId(item) === state.selectedEventId);
    const next = state.events[index + direction];
    if (next) selectJournalEvent(eventId(next));
  }

  function renderAchievements() {
    const missionCount = state.progress.missions.length;
    const visitedCount = state.progress.visited.length;
    const achievements = [
      {
        title: "Người tìm về cội nguồn",
        description: "Hoàn thành manh mối đầu tiên trong Hộp thư bí ẩn.",
        unlocked: missionCount >= 1
      },
      {
        title: "Người giải mã sử liệu",
        description: "Hoàn thành hồ sơ khám phá về nguồn gốc phong trào Tây Sơn.",
        unlocked: state.availableMissions.length > 0 && missionCount >= state.availableMissions.length
      },
      {
        title: "Người theo dấu thời gian",
        description: "Đọc và ghi nhận ít nhất năm dấu mốc lịch sử.",
        unlocked: visitedCount >= 5
      }
    ];

    $("achievementList").innerHTML = achievements.map(item => `
      <div class="achievement-item ${item.unlocked ? "" : "locked"}">
        <strong>${escapeHTML(item.title)}</strong>
        <p>${escapeHTML(item.description)}</p>
        <p>${item.unlocked ? "Đã đạt được" : "Chưa đạt được"}</p>
      </div>`).join("");
  }

  function updateProgressViews() {
    const missionTotal = state.availableMissions.length;
    const missionCount = state.progress.missions.filter(id =>
      state.availableMissions.some(item => item.id === id)
    ).length;
    const visitedCount = state.progress.visited.filter(id =>
      state.events.some(item => eventId(item) === id)
    ).length;
    const eventTotal = state.events.length;
    const missionRatio = missionTotal ? missionCount / missionTotal : 0;
    const journalGoal = Math.min(5, eventTotal);
    const journalRatio = journalGoal ? Math.min(visitedCount, journalGoal) / journalGoal : 0;
    const percent = Math.round(((missionRatio + journalRatio) / 2) * 100);

    $("missionProgress").textContent = missionCount + "/" + missionTotal;
    $("journalProgress").textContent = String(visitedCount);
    $("recordMissionCount").textContent = missionCount + "/" + missionTotal;
    $("recordJournalCount").textContent = String(visitedCount);
    $("recordPercent").textContent = percent + "%";
    $("recordProgressText").textContent = percent + "%";
    $("recordProgressBar").style.width = percent + "%";
    renderAchievements();
  }

  document.querySelectorAll(".discovery-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".discovery-tab").forEach(item => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      document.querySelectorAll(".discovery-panel").forEach(panel => {
        const active = panel.id === tab.dataset.panel;
        panel.classList.toggle("active", active);
        panel.hidden = !active;
      });
      if (tab.dataset.panel === "recordPanel") updateProgressViews();
    });
  });

  $("missionList").addEventListener("click", event => {
    const action = event.target.closest("[data-case-action]");
    const year = event.target.closest("[data-case-year]");
    if (action) handleCaseAction(action.dataset.caseAction);
    if (year) handleCaseYear(year.dataset.caseYear);
  });

  $("journalChapterList").addEventListener("click", event => {
    const button = event.target.closest("[data-journal-event]");
    if (button) selectJournalEvent(button.dataset.journalEvent);
  });

  $("journalSearch").addEventListener("input", renderJournalList);

  $("resetProgress").addEventListener("click", () => {
    if (!window.confirm("Bạn có chắc muốn xóa toàn bộ tiến độ đã lưu trên trình duyệt này?")) return;
    state.progress = { missions: [], visited: [], caseStage: 0 };
    try { localStorage.removeItem(STORAGE_KEY); } catch (error) {
      console.warn("[Discovery] Không thể xóa tiến độ:", error);
    }
    renderMissions();
    renderJournalList();
    if (state.selectedEventId) selectJournalEvent(state.selectedEventId);
    updateProgressViews();
  });

  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  const requestedTabMap = {
    mission: "missionPanel",
    journal: "journalPanel",
    record: "recordPanel"
  };
  const requestedPanel = requestedTabMap[requestedTab];
  if (requestedPanel) {
    document.querySelector('.discovery-tab[data-panel="' + requestedPanel + '"]')?.click();
  }

  loadEvents().catch(error => {
    console.error("[Discovery] Không thể tải dữ liệu:", error);
    $("missionList").innerHTML = '<div class="discovery-empty">Không thể tải dữ liệu sự kiện. Vui lòng kiểm tra FastAPI và kết nối Neo4j, sau đó tải lại trang.</div>';
    $("journalChapterList").innerHTML = '<div class="discovery-empty">Chưa thể kết nối Backend.</div>';
    $("journalDetail").innerHTML = '<div class="discovery-empty">Nhật ký cần dữ liệu từ API /api/timeline/.</div>';
    updateProgressViews();
  });
});
