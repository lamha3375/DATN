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
        caseStage: Number.isInteger(saved.caseStage) ? Math.min(4, Math.max(0, saved.caseStage)) : 0,
        lettersCompleted: Array.isArray(saved.lettersCompleted) ? saved.lettersCompleted : [],\n        pendingLetter: typeof saved.pendingLetter === "string" ? saved.pendingLetter : ""
      };
    } catch {
      return { missions: [], visited: [], caseStage: 0, lettersCompleted: [], pendingLetter: "" };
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
    state.availableMissions = (window.DOSSIER_CONTENT?.letters || []).filter(letter => ids.has(letter.eventId));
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
    const letters = window.DOSSIER_CONTENT?.letters || [];
    const available = letters.filter(letter => state.events.some(event => eventId(event) === letter.eventId));
    state.availableMissions = available;
    if (!available.length) { list.innerHTML = '<div class="discovery-empty">Chưa tìm thấy sự kiện tương ứng trong dữ liệu.</div>'; return; }
    let html = '<div class="letter-catalog-intro"><div><span class="case-eyebrow">KHO THƯ TÂY SƠN · 1771–1802</span><h3>Những phong thư chưa mở</h3><p>Mỗi phong thư lưu giữ một dấu mốc. Chọn thư để mở, đọc nội dung và giải mã câu hỏi cuối thư.</p></div><div class="letter-catalog-count"><strong>' + available.length + '</strong><span>phong thư</span></div></div><div class="letter-grid">';
    available.forEach(letter => {
      const done = (state.progress.lettersCompleted || []).includes(letter.id);
      html += '<button type="button" class="letter-envelope ' + (done ? "is-complete" : "") + '" data-letter-open="' + escapeHTML(letter.id) + '" aria-label="Mở ' + escapeHTML(letter.title) + '"><span class="envelope-topline"><span>HỒ SƠ ' + letter.number + '</span><span>' + (done ? "ĐÃ GIẢI MÃ" : "CHƯA MỞ") + '</span></span><span class="envelope-art" aria-hidden="true"><span class="envelope-back"></span><span class="envelope-paper"><i></i><i></i><i></i></span><span class="envelope-flap"></span><span class="envelope-front"></span><span class="envelope-seal">✦</span></span><span class="envelope-copy"><strong>' + escapeHTML(letter.title) + '</strong><small>' + escapeHTML(letter.subtitle) + '</small><span class="envelope-meta">' + escapeHTML(letter.date) + ' · ' + escapeHTML(letter.category) + '</span></span></button>';
    });
    html += '</div><p class="letter-catalog-note">Lời dẫn trong thư được biên soạn để tạo trải nghiệm khám phá, không phải thư lịch sử nguyên bản. Dữ kiện lịch sử lấy từ bản ghi sự kiện tương ứng.</p>';
    list.innerHTML = html;
    $("missionProgress").textContent = (state.progress.lettersCompleted || []).length + "/" + available.length;
  }

  function openLetter(letterId) {
    const letter = (window.DOSSIER_CONTENT?.letters || []).find(item => item.id === letterId);
    const event = state.events.find(item => eventId(item) === (letter && letter.eventId));
    if (!letter || !event) return;
    const done = (state.progress.lettersCompleted || []).includes(letter.id);
    const story = window.DOSSIER_CONTENT?.letterNarratives?.[letter.id] || {};
    const paragraphs = story.paragraphs || letter.paragraphs || [];
    let html = '<div class="letter-modal-top"><span class="case-eyebrow">THƯ LƯU TRỮ · SỐ ' + escapeHTML(letter.number) + '</span><span class="letter-modal-date">' + escapeHTML(letter.date) + ' · ' + escapeHTML(letter.category) + '</span></div><div class="letter-paper"><div class="letter-paper-stamp">' + escapeHTML(letter.stamp) + '</div><div class="letter-handwriting"><p class="letter-salutation">' + escapeHTML(story.salutation || "Gửi người đang lần tìm dấu tích xưa,") + '</p>';
    paragraphs.forEach(p => { html += '<p>' + escapeHTML(p) + '</p>'; });
    html += '<p class="letter-signature">Người giữ lại những dòng thư này</p></div></div>';
    html += '<section class="letter-history-facts"><div class="letter-section-heading"><span>GHI CHÚ</span><div><small>ĐỐI CHIẾU BỐI CẢNH</small><h3>' + escapeHTML(eventName(event)) + '</h3></div></div><div class="letter-fact"><small>Niên đại</small><strong>' + escapeHTML(eventYear(event)) + '</strong></div><div class="letter-fact"><small>Ghi chép kèm theo</small><p>' + escapeHTML(eventDescription(event)) + '</p></div><div class="letter-fact-pair"><div class="letter-fact"><small>Kết quả</small><p>' + escapeHTML(event.result || "Tư liệu hiện chưa ghi rõ kết quả.") + '</p></div><div class="letter-fact"><small>Ý nghĩa</small><p>' + escapeHTML(event.significance || "Tư liệu hiện chưa ghi rõ ý nghĩa.") + '</p></div></div><div class="letter-image-placeholder"><span>VỊ TRÍ ẢNH TƯ LIỆU</span><strong>' + escapeHTML(letter.imagePlaceholder) + '</strong><small>Chưa có ảnh được xác minh cho mục này.</small></div></section>';
    const question = story.question || letter.question;
    html += '<section class="letter-challenge"><div class="letter-section-heading"><span>THỬ THÁCH</span><div><small>CHỈ MỞ KHÓA KHI GIẢI ĐÚNG</small><h3>' + escapeHTML(letter.task) + '</h3></div></div><p>' + escapeHTML(question) + '</p><label class="letter-answer-label" for="letterAnswerInput">Nhập lời giải của bạn</label><div class="letter-answer-entry"><input id="letterAnswerInput" type="text" autocomplete="off" placeholder="Viết câu trả lời tại đây" ' + (done ? "disabled" : "") + '><button type="button" id="letterAnswerSubmit" ' + (done ? "disabled" : "") + '>Kiểm tra</button></div><p class="letter-feedback" id="letterFeedback" aria-live="polite">' + (done ? "Bạn đã giải mã chính xác phong thư này." : "Thư vẫn đang chờ lời giải của bạn.") + '</p><button type="button" class="letter-hint" id="letterHint">Mở một manh mối</button><p class="letter-hint-text" id="letterHintText" hidden>' + escapeHTML(story.hint || letter.hint) + '</p><p class="letter-lock-note" id="letterLockNote">' + (done ? "Phong thư đã được giải mã. Bạn có thể đóng thư và tiếp tục." : "Bạn đã mở phong thư này. Hãy giải mã chính xác để hoàn tất và tiếp tục.") + '</p></section>';
    $("letterModalContent").innerHTML = html;
    $("letterModal").dataset.activeLetter = letter.id;
    $("letterModal").dataset.solved = String(done);
    $("letterModal").querySelector("[data-letter-close]").hidden = !done;
    $("letterModal").hidden = false;
    document.body.classList.add("letter-modal-open");
    requestAnimationFrame(() => $("letterModal").classList.add("is-visible"));
    $("letterModal").querySelector(".letter-modal-dialog").scrollTop = 0;
    if (!done) setTimeout(() => $("letterAnswerInput")?.focus(), 280);
  }

  function closeLetterModal() {
    const modal = $("letterModal"); if (modal.dataset.solved !== "true") return; modal.classList.remove("is-visible"); document.body.classList.remove("letter-modal-open");
    window.setTimeout(() => { modal.hidden = true; }, 260);
  }

  function normalizeLetterAnswer(value) {
    return String(value || "").trim().toLocaleLowerCase("vi")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d").replace(/[–—-]/g, " ")
      .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  }

  function handleLetterAnswer() {
    const modal = $("letterModal");
    const id = modal.dataset.activeLetter;
    const letter = (window.DOSSIER_CONTENT?.letters || []).find(item => item.id === id);
    const story = window.DOSSIER_CONTENT?.letterNarratives?.[id] || {};
    const feedback = $("letterFeedback");
    const input = $("letterAnswerInput");
    if (!letter || !feedback || !input || modal.dataset.solved === "true") return;
    const accepted = (story.aliases || [letter.answer]).map(normalizeLetterAnswer);
    const submitted = normalizeLetterAnswer(input.value);
    if (!submitted) {
      feedback.textContent = "Bạn chưa nhập lời giải. Hãy đọc thư và thử lại.";
      feedback.classList.add("is-error");
      input.focus();
      return;
    }
    const correct = accepted.includes(submitted);
    if (!correct) {
      feedback.textContent = "Chưa chính xác. Lá thư vẫn chưa được giải mã. Hãy đọc lại các chi tiết, đối chiếu manh mối và thử một lời giải khác.";
      feedback.classList.add("is-error");
      input.select();
      return;
    }
    state.progress.lettersCompleted = state.progress.lettersCompleted || [];
    if (!state.progress.lettersCompleted.includes(id)) state.progress.lettersCompleted.push(id);
    saveProgress();
    modal.dataset.solved = "true";
    feedback.textContent = "Chính xác. Bạn đã giải mã được nội dung bức thư.";
    feedback.classList.remove("is-error");
    input.disabled = true;
    $("letterAnswerSubmit").disabled = true;
    $("letterLockNote").textContent = "Đã giải mã thành công. Bạn có thể đóng thư để trở về hòm thư.";
    modal.querySelector("[data-letter-close]").hidden = false;
    if (!modal.querySelector(".letter-complete-mark")) $("letterLockNote").insertAdjacentHTML("afterend", '<span class="letter-complete-mark">ĐÃ GIẢI MÃ</span>');
    renderMissions();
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
    const missionCount = (state.progress.lettersCompleted || []).length;
    const visitedCount = state.progress.visited.length;
    const achievements = [
      {
        title: "Người tìm về cội nguồn",
        description: "Giải mã phong thư đầu tiên trong Hộp thư bí ẩn.",
        unlocked: missionCount >= 1
      },
      {
        title: "Người giải mã sử liệu",
        description: "Giải mã toàn bộ phong thư hiện có trong kho lưu trữ.",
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
    const missionCount = (state.progress.lettersCompleted || []).filter(id =>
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
    const envelope = event.target.closest("[data-letter-open]");
    if (envelope) { envelope.classList.add("is-opening"); window.setTimeout(() => openLetter(envelope.dataset.letterOpen), 420); }
  });
  $("letterModal").addEventListener("click", event => {
    if (event.target.closest("[data-letter-close]")) closeLetterModal();
    if (event.target === $("letterModal") && $("letterModal").dataset.solved === "true") closeLetterModal();
    if (event.target.closest("#letterAnswerSubmit")) handleLetterAnswer();
    if (event.target.closest("#letterHint")) { $("letterHintText").hidden = !$("letterHintText").hidden; $("letterHint").textContent = $("letterHintText").hidden ? "Mở một manh mối" : "Ẩn manh mối"; }
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("letterModal").hidden && $("letterModal").dataset.solved === "true") closeLetterModal(); if (event.key === "Enter" && !$("letterModal").hidden && $("letterModal").dataset.solved !== "true" && event.target.id === "letterAnswerInput") handleLetterAnswer(); });

  $("journalChapterList").addEventListener("click", event => {
    const button = event.target.closest("[data-journal-event]");
    if (button) selectJournalEvent(button.dataset.journalEvent);
  });

  $("journalSearch").addEventListener("input", renderJournalList);

  $("resetProgress").addEventListener("click", () => {
    if (!window.confirm("Bạn có chắc muốn xóa toàn bộ tiến độ đã lưu trên trình duyệt này?")) return;
    state.progress = { missions: [], visited: [], caseStage: 0, lettersCompleted: [], pendingLetter: "" };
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
