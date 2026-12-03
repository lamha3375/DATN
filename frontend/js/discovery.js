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
        lettersCompleted: Array.isArray(saved.lettersCompleted) ? saved.lettersCompleted : [],
        pendingLetter: typeof saved.pendingLetter === "string" ? saved.pendingLetter : ""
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
    const completed = available.filter(letter => (state.progress.lettersCompleted || []).includes(letter.id));
    const waiting = available.filter(letter => !(state.progress.lettersCompleted || []).includes(letter.id));
    const envelope = (letter, done) => '<button type="button" class="letter-envelope ' + (done ? "is-complete" : "") + '" data-letter-open="' + escapeHTML(letter.id) + '" aria-label="' + (done ? "Đọc lại " : "Mở ") + escapeHTML(letter.title) + '"><span class="envelope-topline"><span>THƯ SỐ ' + escapeHTML(letter.number) + '</span><span>' + (done ? "ĐÃ LƯU VÀO TỦ" : "ĐANG CHỜ") + '</span></span><span class="envelope-art" aria-hidden="true"><span class="envelope-back"></span><span class="envelope-paper"><i></i><i></i><i></i></span><span class="envelope-flap"></span><span class="envelope-front"></span><span class="envelope-seal">✦</span></span><span class="envelope-copy"><strong>' + escapeHTML(letter.title) + '</strong><small>' + escapeHTML(letter.subtitle) + '</small><span class="envelope-meta">' + escapeHTML(letter.date) + ' · ' + escapeHTML(letter.category) + '</span></span></button>';
    let html = '<div class="letter-catalog-intro"><div><span class="case-eyebrow">KHO THƯ TÂY SƠN · 1771–1802</span><h3>Thư đang chờ giải mã</h3><p>Những lá thư chưa tìm được lời giải vẫn được giữ nguyên tại đây. Mỗi thư có thể mở lại bất cứ lúc nào.</p></div><div class="letter-catalog-count"><strong>' + waiting.length + '</strong><span>đang chờ</span></div></div>';
    html += '<div class="letter-grid">' + (waiting.length ? waiting.map(letter => envelope(letter, false)).join("") : '<p class="letter-catalog-note">Bạn đã giải mã tất cả thư trong ngăn chờ.</p>') + '</div>';
    html += '<section class="letter-cabinet"><button type="button" class="letter-cabinet-toggle" id="letterCabinetToggle" aria-expanded="' + (state.cabinetOpen ? "true" : "false") + '"><span><strong>Ngăn tủ thư đã giải</strong><small>' + completed.length + ' phong thư được cất giữ</small></span><span class="letter-cabinet-chevron">' + (state.cabinetOpen ? "−" : "+") + '</span></button><div class="letter-cabinet-content" id="letterCabinetContent" ' + (state.cabinetOpen ? "" : "hidden") + '><div class="letter-grid">' + (completed.length ? completed.map(letter => envelope(letter, true)).join("") : '<p class="letter-cabinet-empty">Những lá thư đã giải mã sẽ được lưu tại ngăn tủ này.</p>') + '</div></div></section>';
    html += '<p class="letter-catalog-note">Các lá thư là nội dung dẫn chuyện được biên soạn từ dữ liệu lịch sử, không phải thư nguyên bản còn lưu truyền.</p>';
    list.innerHTML = html;
    $("missionProgress").textContent = completed.length + "/" + available.length;
    $("letterCabinetToggle")?.addEventListener("click", () => { state.cabinetOpen = !state.cabinetOpen; renderMissions(); });
  }

  function openLetter(letterId) {
    const letter = (window.DOSSIER_CONTENT?.letters || []).find(item => item.id === letterId);
    const event = state.events.find(item => eventId(item) === (letter && letter.eventId));
    if (!letter || !event) return;
    const done = (state.progress.lettersCompleted || []).includes(letter.id);
    const story = window.DOSSIER_CONTENT?.letterNarratives?.[letter.id] || {};
    const challenge = story.challenge || { type:"text", prompt:letter.question || "Hãy ghi lời giải.", answer:letter.answer, hint:letter.hint };
    let html = '<div class="letter-modal-top"><span class="case-eyebrow">THƯ LƯU TRỮ · SỐ ' + escapeHTML(letter.number) + '</span><span class="letter-modal-date">' + escapeHTML(letter.date) + ' · ' + escapeHTML(letter.category) + '</span></div><div class="letter-paper"><div class="letter-paper-stamp">' + escapeHTML(letter.stamp) + '</div><div class="letter-handwriting"><p class="letter-salutation">' + escapeHTML(story.salutation || "Kính gửi người lưu giữ những trang sử,") + '</p>';
    (story.paragraphs || letter.paragraphs || []).forEach(p => { html += '<p>' + escapeHTML(p) + '</p>'; });
    html += '<p class="letter-signature">Người gửi thư</p></div></div>';
    html += '<div class="letter-image-placeholder"><span>TƯ LIỆU GỬI KÈM</span><strong>' + escapeHTML(letter.imagePlaceholder || "Vị trí ảnh tư liệu") + '</strong><small>Ảnh sẽ được bổ sung khi xác minh được tư liệu phù hợp.</small></div>';
    html += '<section class="letter-challenge"><div class="letter-section-heading"><span>PHẦN HỒI ÂM</span><div><small>GIẢI MÃ NỘI DUNG BỨC THƯ</small><h3>' + escapeHTML(letter.task || "Hãy hoàn thành phần ghi chú còn thiếu") + '</h3></div></div><p class="letter-challenge-prompt">' + escapeHTML(challenge.prompt || "Hãy điền lời giải.") + '</p>';
    if (challenge.type === "select") {
      html += '<label class="letter-answer-label" for="letterAnswerSelect">Chọn nội dung phù hợp</label><select id="letterAnswerSelect" class="letter-answer-select" ' + (done ? "disabled" : "") + '><option value="">-- Chọn câu trả lời --</option>' + (challenge.options || []).map(option => '<option value="' + escapeHTML(option) + '">' + escapeHTML(option) + '</option>').join("") + '</select>';
    } else {
      html += '<label class="letter-answer-label" for="letterAnswerInput">' + (challenge.type === "fill" ? "Điền phần còn thiếu" : "Viết lời hồi âm") + '</label><div class="letter-answer-entry"><input id="letterAnswerInput" type="text" autocomplete="off" placeholder="' + (challenge.type === "fill" ? "Điền từ hoặc cụm từ còn thiếu" : "Nhập câu trả lời") + '" ' + (done ? "disabled" : "") + '><button type="button" id="letterAnswerSubmit" ' + (done ? "disabled" : "") + '>Gửi hồi âm</button></div>';
    }
    if (challenge.type === "select") html += '<button type="button" class="letter-answer-submit" id="letterAnswerSubmit" ' + (done ? "disabled" : "") + '>Gửi hồi âm</button>';
    html += '<p class="letter-feedback" id="letterFeedback" aria-live="polite">' + (done ? "Bức thư đã được giải mã và cất vào ngăn tủ." : "Hãy tìm chi tiết trong thư để hoàn thành lời hồi âm.") + '</p><button type="button" class="letter-hint" id="letterHint">Mở mẩu ghi chú gợi ý</button><p class="letter-hint-text" id="letterHintText" hidden>' + escapeHTML(challenge.hint || story.hint || letter.hint || "Hãy đọc lại các chi tiết về thời gian, địa danh và nhân vật.") + '</p><p class="letter-lock-note">Nhấn Esc hoặc nút × để rời thư; phần đang làm sẽ được giữ lại. Khi giải đúng, thư sẽ được cất vào ngăn tủ đã giải.</p></section>';
    $("letterModalContent").innerHTML = html;
    const modal = $("letterModal");
    modal.dataset.activeLetter = letter.id;
    modal.dataset.solved = String(done);
    modal.hidden = false;
    document.body.classList.add("letter-modal-open");
    requestAnimationFrame(() => modal.classList.add("is-visible"));
    modal.querySelector(".letter-modal-dialog").scrollTop = 0;
    if (!done) setTimeout(() => ( $("letterAnswerInput") || $("letterAnswerSelect") )?.focus(), 280);
  }

  function closeLetterModal() {
    const modal = $("letterModal");
    if (modal.hidden) return;
    modal.classList.remove("is-visible");
    document.body.classList.remove("letter-modal-open");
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
    const challenge = story.challenge || { answer:letter?.answer };
    const feedback = $("letterFeedback");
    const input = $("letterAnswerInput");
    const select = $("letterAnswerSelect");
    if (!letter || !feedback || modal.dataset.solved === "true") return;
    const submitted = select ? select.value : input?.value;
    if (!String(submitted || "").trim()) {
      feedback.textContent = "Phần hồi âm còn để trống. Hãy đọc thư và điền nội dung còn thiếu.";
      feedback.classList.add("is-error");
      (select || input)?.focus();
      return;
    }
    const accepted = [challenge.answer, ...(challenge.accepted || [])].filter(Boolean).map(normalizeLetterAnswer);
    if (!accepted.includes(normalizeLetterAnswer(submitted))) {
      feedback.textContent = "Chi tiết này chưa khớp với bức thư. Hãy đối chiếu lại mốc thời gian, tên riêng và những dòng ghi chú.";
      feedback.classList.add("is-error");
      (select || input)?.focus();
      if (input) input.select();
      return;
    }
    state.progress.lettersCompleted = state.progress.lettersCompleted || [];
    if (!state.progress.lettersCompleted.includes(id)) state.progress.lettersCompleted.push(id);
    state.progress.pendingLetter = "";
    saveProgress();
    modal.dataset.solved = "true";
    feedback.textContent = "Đã tìm được lời giải. Bức thư được chuyển vào ngăn tủ đã giải.";
    feedback.classList.remove("is-error");
    if (input) input.disabled = true;
    if (select) select.disabled = true;
    $("letterAnswerSubmit").disabled = true;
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

  const JOURNAL_VIEWPOINTS = {
    resident: { label: "Người dân vùng Tây Sơn", note: "Lăng kính đọc: chú ý đời sống thường nhật, tác động của biến động và tình cảnh cư dân địa phương." },
    soldier: { label: "Người lính trong nghĩa quân", note: "Lăng kính đọc: chú ý lực lượng tham gia, diễn biến quân sự và kết quả của sự kiện; không giả lập lời chứng cá nhân." },
    trader: { label: "Người buôn bán", note: "Lăng kính đọc: chú ý đường giao thương, địa bàn, nguồn hàng và ảnh hưởng của chiến sự đến việc buôn bán." },
    recorder: { label: "Người ghi chép sự kiện", note: "Lăng kính đọc: ưu tiên mốc thời gian, nhân vật, địa điểm và đối chiếu dữ kiện lịch sử." }
  };

  function journalImage(event) {
    const value = event?.imageUrl || event?.image_url || event?.image || event?.thumbnail || "";
    return typeof value === "string" ? value : "";
  }

  function journalQuestion(event) {
    const year = eventYear(event);
    const questions = {
      "1771": {
        prompt: "Phong trào Tây Sơn bùng nổ vào năm nào?",
        options: ["1765", "1771", "1773", "1785"],
        answer: "1771",
        explanation: "Năm 1771 được xác định là mốc bùng nổ phong trào khởi nghĩa Tây Sơn."
      },
      "1785": {
        prompt: "Chiến thắng Rạch Gầm – Xoài Mút gắn với cuộc kháng chiến chống lực lượng nào?",
        options: ["Quân Xiêm", "Quân Thanh", "Quân Trịnh", "Quân Pháp"],
        answer: "Quân Xiêm",
        explanation: "Trận Rạch Gầm – Xoài Mút năm 1785 là chiến thắng của quân Tây Sơn trước quân Xiêm."
      },
      "1789": {
        prompt: "Chiến thắng Ngọc Hồi – Đống Đa diễn ra trong cuộc kháng chiến chống quân nào?",
        options: ["Quân Xiêm", "Quân Thanh", "Quân Trịnh", "Quân Minh"],
        answer: "Quân Thanh",
        explanation: "Chiến thắng mùa xuân Kỷ Dậu 1789 gắn với cuộc kháng chiến chống quân Thanh."
      },
      "1802": {
        prompt: "Năm 1802 đánh dấu sự kiện nào trong lịch sử triều Tây Sơn?",
        options: ["Phong trào Tây Sơn bùng nổ", "Chiến thắng Rạch Gầm – Xoài Mút", "Triều Tây Sơn chấm dứt", "Nguyễn Huệ lên ngôi"],
        answer: "Triều Tây Sơn chấm dứt",
        explanation: "Năm 1802, Nguyễn Ánh lập triều Nguyễn; triều đại Tây Sơn kết thúc."
      }
    };
    if (questions[year]) return questions[year];
    const years = [...new Set(state.events.map(eventYear).filter(value => value !== "Chưa rõ năm"))];
    const nearby = years.filter(value => value !== year).slice(0, 3);
    const options = [...new Set([year, ...nearby])];
    return {
      prompt: "Sự kiện đang đọc được ghi nhận vào năm nào?",
      options: options.length >= 2 ? options : [year, String(Number(year) - 1), String(Number(year) + 1)],
      answer: year,
      explanation: "Năm được lấy từ trường thời gian của sự kiện trong dữ liệu hệ thống."
    };
  }

  function renderJournalList() {
    const list = $("journalChapterList");
    if (!state.events.length) {
      list.innerHTML = '<div class="discovery-empty">Chưa có dữ liệu sự kiện từ Backend.</div>';
      return;
    }
    const keyword = $("journalSearch").value.trim().toLocaleLowerCase("vi");
    const filtered = state.events.filter(event =>
      (eventName(event) + " " + eventYear(event)).toLocaleLowerCase("vi").includes(keyword)
    );
    if (!filtered.length) {
      list.innerHTML = '<div class="discovery-empty">Không tìm thấy dấu mốc phù hợp.</div>';
      return;
    }
    const groups = new Map();
    filtered.forEach(event => {
      const year = eventYear(event);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(event);
    });
    list.innerHTML = [...groups.entries()].map(([year, events]) => {
      const featured = ["1771", "1785", "1789", "1802"].includes(year);
      return `
        <section class="journal-year-group">
          <div class="journal-year-heading"><strong>${escapeHTML(year)}</strong>${featured ? '<span>CHƯƠNG CHÍNH</span>' : ""}</div>
          ${events.map(event => {
            const id = eventId(event);
            const visited = state.progress.visited.includes(id);
            return `<button type="button" class="journal-chapter ${id === state.selectedEventId ? "active" : ""}" data-journal-event="${escapeHTML(id)}">
              <span class="journal-chapter-mark">${visited ? "✓" : "—"}</span>
              <span><strong>${escapeHTML(eventName(event))}</strong><small>${visited ? "Đã đọc" : "Mở trang nhật ký"}</small></span>
            </button>`;
          }).join("")}
        </section>`;
    }).join("");
  }

  function selectJournalEvent(id, animate = false) {
    const event = state.events.find(item => eventId(item) === id);
    if (!event) return;
    const page = $("journalDetail");
    const previousIndex = state.events.findIndex(item => eventId(item) === state.selectedEventId);
    const nextIndex = state.events.findIndex(item => eventId(item) === id);
    const render = () => {
      state.selectedEventId = id;
      const visited = state.progress.visited.includes(id);
      const index = nextIndex;
      const description = eventDescription(event);
      const significance = event.significance || event.result || "Dữ liệu hiện chưa có phần ý nghĩa riêng cho dấu mốc này.";
      const period = event.period || "Phong trào và triều đại Tây Sơn (1771–1802)";
      const imageUrl = journalImage(event);
      const viewpoint = $("journalViewpoint")?.value || "recorder";
      const viewpointInfo = JOURNAL_VIEWPOINTS[viewpoint] || JOURNAL_VIEWPOINTS.recorder;
      const question = journalQuestion(event);
      page.innerHTML = `
        <div class="journal-page-topline"><span>NHẬT KÝ CỦA NGƯỜI DU HÀNH</span><span>${visited ? "ĐÃ GHI VÀO SỔ" : "TRANG CHƯA ĐỌC"}</span></div>
        <div class="journal-page-date"><span>NGÀY GHI CHÉP</span><strong>${escapeHTML(eventYear(event))}</strong></div>
        <h4 class="journal-page-title">${escapeHTML(eventName(event))}</h4>
        <div class="journal-page-meta">${escapeHTML(event.eventType || event.event_type || "DẤU MỐC LỊCH SỬ")} · ${escapeHTML(period)}</div>
        <div class="journal-page-illustration ${imageUrl ? "has-image" : ""}">
          ${imageUrl ? `<img src="${escapeHTML(imageUrl)}" alt="Hình minh họa cho ${escapeHTML(eventName(event))}" loading="lazy" onerror="this.parentElement.classList.remove('has-image');this.remove();">` : ""}
          <div class="journal-illustration-placeholder"><span class="journal-illustration-seal">✥</span><strong>${escapeHTML(eventYear(event))}</strong><small>MINH HỌA TƯ LIỆU</small><span class="journal-illustration-caption">Hành trình qua những dấu mốc Tây Sơn</span></div>
        </div>
        <div class="journal-viewpoint-row">
          <label for="journalViewpoint">GÓC NHÌN HÀNH TRÌNH</label>
          <select id="journalViewpoint" class="form-select">
            ${Object.entries(JOURNAL_VIEWPOINTS).map(([key, value]) => `<option value="${key}" ${key === viewpoint ? "selected" : ""}>${escapeHTML(value.label)}</option>`).join("")}
          </select>
        </div>
        <p class="journal-viewpoint-note" id="journalViewpointNote">${escapeHTML(viewpointInfo.note)}</p>
        <div class="journal-story-copy"><p>${escapeHTML(description)}</p></div>
        <div class="journal-knowledge-note"><span>GHI CHÉP LỊCH SỬ</span><p>${escapeHTML(significance)}</p></div>
        <section class="journal-question" data-journal-question>
          <div class="journal-question-kicker">DỪNG BÚT · KIỂM TRA KIẾN THỨC</div>
          <h5>${escapeHTML(question.prompt)}</h5>
          <div class="journal-question-options">
            ${question.options.map(option => `<button type="button" class="journal-answer-option" data-journal-answer="${escapeHTML(option)}">${escapeHTML(option)}</button>`).join("")}
          </div>
          <p class="journal-question-feedback" id="journalQuestionFeedback" hidden></p>
        </section>
        <div class="journal-page-actions">
          <button type="button" id="previousChapter" ${index <= 0 ? "disabled" : ""}>← Trang trước</button>
          <button type="button" id="markJournalRead" ${visited ? "disabled" : ""}>${visited ? "Đã ghi nhận đã đọc" : "Ghi dấu trang này"}</button>
          <button type="button" id="nextChapter" ${index >= state.events.length - 1 ? "disabled" : ""}>Trang sau →</button>
        </div>
        <div class="journal-page-number">— ${index + 1} —</div>
      `;
      page.dataset.questionAnswer = question.answer;
      page.dataset.questionExplanation = question.explanation;
      renderJournalList();
      $("journalProgress").textContent = String(state.progress.visited.length);
      $("journalPageCounter").textContent = `TRANG ${index + 1} / ${state.events.length}`;
      $("journalReadCounter").textContent = `${state.progress.visited.length} dấu mốc đã đọc`;
      $("previousChapter")?.addEventListener("click", () => moveJournal(-1));
      $("nextChapter")?.addEventListener("click", () => moveJournal(1));
      $("markJournalRead")?.addEventListener("click", () => {
        if (!state.progress.visited.includes(id)) {
          state.progress.visited.push(id);
          saveProgress();
          selectJournalEvent(id);
        }
      });
      $("journalViewpoint")?.addEventListener("change", event => {
        const info = JOURNAL_VIEWPOINTS[event.target.value] || JOURNAL_VIEWPOINTS.recorder;
        $("journalViewpointNote").textContent = info.note;
      });
      page.querySelectorAll("[data-journal-answer]").forEach(button => {
        button.addEventListener("click", () => {
          const feedback = $("journalQuestionFeedback");
          const correct = button.dataset.journalAnswer === page.dataset.questionAnswer;
          page.querySelectorAll("[data-journal-answer]").forEach(option => {
            option.disabled = true;
            if (option.dataset.journalAnswer === page.dataset.questionAnswer) option.classList.add("is-correct");
          });
          if (correct) {
            feedback.textContent = "Chính xác. " + page.dataset.questionExplanation;
            feedback.classList.add("is-correct");
          } else {
            feedback.textContent = "Chưa chính xác. Đáp án đúng: " + page.dataset.questionAnswer + ". " + page.dataset.questionExplanation;
            feedback.classList.add("is-wrong");
            button.classList.add("is-wrong");
          }
          feedback.hidden = false;
        });
      });
    };
    if (animate && previousIndex !== -1 && previousIndex !== nextIndex) {
      page.classList.remove("is-turning-forward", "is-turning-back");
      page.classList.add(nextIndex > previousIndex ? "is-turning-forward" : "is-turning-back");
      window.setTimeout(() => {
        render();
        page.classList.remove("is-turning-forward", "is-turning-back");
      }, 180);
    } else render();
  }

  function moveJournal(direction) {
    const index = state.events.findIndex(item => eventId(item) === state.selectedEventId);
    const next = state.events[index + direction];
    if (next) selectJournalEvent(eventId(next), true);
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
    if (event.target === $("letterModal")) closeLetterModal();
    if (event.target.closest("#letterAnswerSubmit")) handleLetterAnswer();
    if (event.target.closest("#letterHint")) { $("letterHintText").hidden = !$("letterHintText").hidden; $("letterHint").textContent = $("letterHintText").hidden ? "Mở một manh mối" : "Ẩn manh mối"; }
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !$("letterModal").hidden) closeLetterModal(); if (event.key === "Enter" && !$("letterModal").hidden && $("letterModal").dataset.solved !== "true" && ["letterAnswerInput","letterAnswerSelect"].includes(event.target.id)) handleLetterAnswer(); });

  $("journalChapterList").addEventListener("click", event => {
    const button = event.target.closest("[data-journal-event]");
    if (button) selectJournalEvent(button.dataset.journalEvent, true);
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
