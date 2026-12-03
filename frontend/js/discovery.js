document.addEventListener("DOMContentLoaded", () => {
  const STORAGE_KEY = "tay-son-su-ky.discovery-progress.v1";

  const missions = [
    {
      id: "mission-1771",
      eventId: "EVT_001",
      title: "Bức thư mở đầu",
      question: "Phong trào Tây Sơn bùng nổ vào năm nào?",
      choices: ["1769", "1771", "1773", "1785"],
      answer: "1771",
      hint: "Hãy tìm mốc mở đầu phong trào trong giai đoạn 1771–1802.",
      evidence: "Năm 1771, ba anh em nhà Tây Sơn dựng cờ khởi nghĩa và lập căn cứ ở Tây Sơn Thượng đạo.",
      source: "Lịch sử Việt Nam – Tập 4, tr. 331, 335, 391; Quang Trung – Anh hùng dân tộc, tr. 27–28."
    },
    {
      id: "mission-1785",
      eventId: "EVT_009",
      title: "Dấu mốc trên sông Tiền",
      question: "Nhân vật nào chỉ huy quân Tây Sơn trong sự kiện Rạch Gầm – Xoài Mút?",
      choices: ["Nguyễn Nhạc", "Nguyễn Huệ", "Nguyễn Lữ", "Nguyễn Quang Toản"],
      answer: "Nguyễn Huệ",
      hint: "Đây là người sau này lên ngôi hoàng đế với niên hiệu Quang Trung.",
      evidence: "Dữ liệu sự kiện EVT_009 ghi nhận Nguyễn Huệ là nhân vật chỉ huy quân Tây Sơn trong trận Rạch Gầm – Xoài Mút.",
      source: "Quang Trung – Anh hùng dân tộc (1788–1792), tr. 27–168; Đại Nam thực lục – Tập một, Tiền biên, tr. 177–191."
    },
    {
      id: "mission-1789",
      eventId: "EVT_016",
      title: "Mùa xuân Kỷ Dậu",
      question: "Trận Ngọc Hồi – Đống Đa gắn với năm dương lịch nào?",
      choices: ["1785", "1788", "1789", "1792"],
      answer: "1789",
      hint: "Sự kiện diễn ra vào mồng 5 Tết Kỷ Dậu.",
      evidence: "Dữ liệu sự kiện EVT_016 ghi nhận trận Ngọc Hồi – Đống Đa diễn ra ngày 30/01/1789.",
      source: "Quang Trung – Anh hùng dân tộc, tr. 127–132, 155–156; Đại Nam thực lục – Tập một, tr. 155–156."
    }
  ];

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
        visited: Array.isArray(saved.visited) ? saved.visited : []
      };
    } catch {
      return { missions: [], visited: [] };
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
    if (!state.availableMissions.length) {
      list.innerHTML = '<div class="discovery-empty">Không tìm thấy các sự kiện gốc của thử thách trong dữ liệu hiện tại. Hãy kiểm tra dữ liệu Neo4j và đồng bộ mã sự kiện.</div>';
      return;
    }

    list.innerHTML = state.availableMissions.map((mission, index) => {
      const completed = state.progress.missions.includes(mission.id);
      const event = state.events.find(item => eventId(item) === mission.eventId);
      const title = event ? eventName(event) : mission.title;
      return `
        <article class="mission-card" data-mission-card="${escapeHTML(mission.id)}">
          <div class="mission-card-top">
            <span class="mission-label">MANH MỐI 0${index + 1}</span>
            <span class="mission-state">${completed ? "Đã hoàn thành" : "Chưa giải mã"}</span>
          </div>
          <h3>${escapeHTML(mission.title)}</h3>
          <p class="mission-question">${escapeHTML(mission.question)}</p>
          <div class="mission-choices">
            ${mission.choices.map(choice => `
              <button type="button" class="mission-choice" data-mission="${escapeHTML(mission.id)}" data-choice="${escapeHTML(choice)}" ${completed ? "disabled" : ""}>
                ${escapeHTML(choice)}
              </button>`).join("")}
          </div>
          <div class="mission-feedback" id="feedback-${escapeHTML(mission.id)}" ${completed ? "" : "hidden"}>
            <strong>${completed ? "Đã giải mã chính xác" : ""}</strong>
            <div class="mission-evidence">
              <strong>Dẫn chứng đối chiếu</strong>
              ${escapeHTML(mission.evidence)}
              <small>Nguồn tham khảo: ${escapeHTML(mission.source)}</small>
              <small>Sự kiện liên kết: ${escapeHTML(title)} (${escapeHTML(mission.eventId)})</small>
            </div>
          </div>
          ${completed ? "" : `<button type="button" class="mission-hint" data-hint="${escapeHTML(mission.id)}">Xem gợi ý</button>`}
        </article>`;
    }).join("");
  }

  function answerMission(missionId, choice) {
    const mission = state.availableMissions.find(item => item.id === missionId);
    if (!mission || state.progress.missions.includes(missionId)) return;

    const feedback = $("feedback-" + missionId);
    if (!feedback) return;

    if (choice === mission.answer) {
      state.progress.missions.push(missionId);
      saveProgress();
      renderMissions();
      const updated = $("feedback-" + missionId);
      if (updated) updated.scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }

    feedback.hidden = false;
    feedback.classList.remove("is-correct");
    feedback.innerHTML = "<strong>Chưa chính xác.</strong><div>Hãy xem gợi ý và thử lại. Bạn có thể đối chiếu thông tin trong phần dẫn chứng sau khi hoàn thành.</div>";
  }

  function showHint(missionId) {
    const mission = state.availableMissions.find(item => item.id === missionId);
    if (!mission) return;
    const feedback = $("feedback-" + missionId);
    if (!feedback) return;
    feedback.hidden = false;
    feedback.innerHTML = "<strong>Gợi ý</strong><div>" + escapeHTML(mission.hint) + "</div>";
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
    const description = eventDescription(event);
    const result = event.result ?? "Chưa có thông tin kết quả.";
    const significance = event.significance ?? "Chưa có thông tin ý nghĩa lịch sử.";

    $("journalDetail").innerHTML = `
      <span class="journal-detail-year">${escapeHTML(eventYear(event))} · ${escapeHTML(event.eventType ?? event.event_type ?? "SỰ KIỆN LỊCH SỬ")}</span>
      <h3>${escapeHTML(eventName(event))}</h3>
      <h4>Diễn biến</h4>
      <p>${escapeHTML(description)}</p>
      <h4>Kết quả</h4>
      <p>${escapeHTML(result)}</p>
      <h4>Ý nghĩa lịch sử</h4>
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
        description: "Hoàn thành cả ba thử thách dựa trên sự kiện đã xác minh.",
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
    const missionTotal = state.availableMissions.length || missions.length;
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
    const choice = event.target.closest("[data-mission][data-choice]");
    const hint = event.target.closest("[data-hint]");
    if (choice) answerMission(choice.dataset.mission, choice.dataset.choice);
    if (hint) showHint(hint.dataset.hint);
  });

  $("journalChapterList").addEventListener("click", event => {
    const button = event.target.closest("[data-journal-event]");
    if (button) selectJournalEvent(button.dataset.journalEvent);
  });

  $("journalSearch").addEventListener("input", renderJournalList);

  $("resetProgress").addEventListener("click", () => {
    if (!window.confirm("Bạn có chắc muốn xóa toàn bộ tiến độ đã lưu trên trình duyệt này?")) return;
    state.progress = { missions: [], visited: [] };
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
