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
    const match = value.match(/^\d{3,4}/);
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
      .sort((a, b) => {
        const dateA = String(a.startDate ?? a.start_date ?? a.year ?? "");
        const dateB = String(b.startDate ?? b.start_date ?? b.year ?? "");
        if (!dateA && dateB) return 1;
        if (dateA && !dateB) return -1;
        return dateA.localeCompare(dateB, "vi");
      });

    populateJournalTypeFilter();

    const ids = new Set(state.events.map(eventId));
    state.availableMissions = (window.DOSSIER_CONTENT?.letters || []).filter(letter => ids.has(letter.eventId));
    renderMissions();
    renderJournalList();
    updateProgressViews();

    if (state.events.length) {
      $("journalChapterList").innerHTML = '<div class="discovery-loading">Chọn người viết để mở cuốn nhật ký.</div>';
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
    scholar:{label:"Thầy đồ nghèo ở trấn Sơn Nam",title:"SỔ TAY NGƯỜI DẠY HỌC",from:1786,to:1792,places:["Sơn Nam","Nam Định","Hưng Yên","Thăng Long","Bắc Hà","Hà Nội"],intro:"Ta từng quen với sách vở và phép học cũ. Nay thời cuộc đổi thay, điều khiến ta băn khoăn không chỉ là triều đại nào đang nắm quyền, mà còn là chữ nghĩa và con đường học hành của con trẻ.",life:"Ở trấn Sơn Nam, ta nhìn biến động qua trường học, làng xóm, người phiêu tán và những mùa đói kém. Những điều mắt thấy phải tách khỏi lời đồn truyền về kinh thành.",lens:"Góc nhìn của người dạy học bình dân: chữ Hán, chữ Nôm, khoa cử, trật tự làng xã và việc khôi phục sản xuất.",thought:"Nếu phép học đổi thay, điều gì nên giữ lại và điều gì cần học lại?"},
    craftsman:{label:"Thợ rèn / thợ đóng thuyền ở Quy Nhơn – Phú Xuân",title:"SỔ TAY NGƯỜI THỢ",from:1775,to:1799,places:["Quy Nhơn","Quy Nhon","Phú Xuân","Phu Xuan","Huế","Thị Nại","Thuận Hóa","Bình Định"],intro:"Ta sống bằng tay nghề và công việc trong xưởng. Việc triều đình hay chiến trận đến với ta trước hết qua đơn đặt hàng, vật liệu, thời hạn và những người thợ được gọi đi.",life:"Ta để ý tiếng búa, gỗ, sắt, tiền công và tin tức truyền từ bến thuyền. Điều gì không có trong bản ghi thì ta không thể quả quyết.",lens:"Lao động thủ công, công xưởng, nhu cầu quân sự và tác động của các chiến dịch đến đời sống người thợ.",thought:"Sau mỗi lần binh đao, xưởng thợ và người làm nghề sẽ còn lại những gì?"},
    merchant:{label:"Thương nhân đường dài tuyến Hội An – Gia Định",title:"SỔ HÀNG NGƯỜI BUÔN",from:1773,to:1801,places:["Hội An","Hoi An","Cửa Đại","Đà Nẵng","Quảng Nam","Gia Định","Sài Gòn","Mỹ Tho","Cù Lao Phố","Biên Hòa","Bình Thuận"],intro:"Ta tính đường đi bằng ngày gió thuận, chuyến hàng và bến có thể cập. Một tin đổi chủ vùng đất cũng đủ khiến người buôn phải tính lại đường hàng.",life:"Ta quan tâm hàng hóa, bến bãi, thuế khóa và sự an toàn của chuyến đi. Giá cả cụ thể chỉ được ghi khi có tư liệu xác nhận, không tự đặt ra con số.",lens:"Trao đổi hàng hóa, giao thông, an toàn tuyến buôn bán, thuế khóa và sự thay đổi quyền kiểm soát địa phương.",thought:"Một bến cảng yên ổn đáng giá thế nào đối với người sống nhờ đường buôn?"},
    farmer:{label:"Người phụ nữ giữ ruộng ở Quảng Nam – Bình Thuận",title:"SỔ NHÀ NGƯỜI GIỮ RUỘNG",from:1771,to:1802,places:["Quảng Nam","Quang Nam","Bình Thuận","Binh Thuan","Quảng Ngãi","Phú Yên","Diên Khánh","Khánh Hòa"],intro:"Ta ghi những điều gần nhà hơn cả: ruộng đang vào vụ, con cái, người thân vắng mặt và những việc phải lo trong làng.",life:"Khi chiến sự đi qua vùng đất, người ở lại vẫn phải lo mùa màng và sinh kế. Những chuyện riêng của một gia đình trong cuốn sổ này là hư cấu, không phải lời chứng lịch sử.",lens:"Sinh kế nông nghiệp, nghĩa vụ thuế và tuyển lính, sự chia cắt gia đình và những thay đổi trong làng xã.",thought:"Điều bình dị nào sẽ giúp gia đình đứng vững qua một mùa biến động?"},
    religious:{label:"Tu sĩ / người giúp việc nhà thờ ở Đàng Trong – Bắc Hà",title:"SỔ GHI CHÉP NƠI NHÀ THỜ",from:1771,to:1802,places:["Đàng Trong","Dang Trong","Bắc Hà","Bac Ha","Phú Xuân","Thăng Long","Kẻ Chợ","Nghệ An","Hội An"],intro:"Ta thường nghe nhiều thứ tiếng và gặp những tập tục khác nhau. Tin tức từ người đi đường đôi khi khác với điều mắt thấy tại nơi mình sống.",life:"Ta quan sát sự giao tiếp giữa cộng đồng địa phương và người phương Tây, nhưng không xem mọi lời truyền về chính quyền hay giáo sĩ là sự thật đã được xác nhận.",lens:"Giao tiếp Đông – Tây, hoạt động truyền giáo, thái độ của chính quyền và tin tức về quan hệ ngoại giao.",thought:"Làm sao phân biệt điều mắt thấy với lời đồn về những người đến từ phương xa?"}
  };
  const JOURNAL_REFLECTION_KEY="tay-son-su-ky.journal-reflections.v1";
  let journalProfile="";
  let journalReflections={};
  try{journalReflections=JSON.parse(localStorage.getItem(JOURNAL_REFLECTION_KEY)||"{}")||{};}catch{journalReflections={};}
  function saveJournalReflection(id,value){journalReflections[journalProfile+":"+id]=value;try{localStorage.setItem(JOURNAL_REFLECTION_KEY,JSON.stringify(journalReflections));}catch(error){console.warn("[Discovery] Không thể lưu cảm nhận:",error);}}
  function journalDoodle(profile,year){
    const art={
      resident:'<path d="M45 115L110 58L175 115V160H45Z M88 160V120H130V160 M28 172Q70 150 110 172T192 172"/>',
      soldier:'<path d="M110 35L78 90H142Z M90 90V150H130V90 M110 35V15 M100 25L110 15L120 25 M65 155L155 65"/>',
      trader:'<path d="M48 95H172L155 155H65Z M40 95L58 58H160L180 95Z M80 58V38H140V58 M72 118H148"/>',
      recorder:'<path d="M55 45Q110 25 165 45V155Q110 130 55 155Z M110 42V145 M70 70H98 M70 92H98 M122 70H150 M122 92H150"/>'
    };
    return '<svg class="journal-doodle" viewBox="0 0 220 190" role="img" aria-label="Minh họa nét vẽ tay năm '+escapeHTML(year)+'"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+(art[profile]||art.recorder)+'</g><g fill="currentColor"><circle cx="28" cy="42" r="2"/><circle cx="188" cy="62" r="2"/><path d="M25 80l10 -5m-5 14l10 -3M175 165l10 -8"/></g><text x="110" y="183" text-anchor="middle" fill="currentColor" font-size="10">'+escapeHTML(year)+' · GHI CHÉP BÊN LỀ</text></svg>';
  }
  function populateJournalTypeFilter() {
    const select = $("journalTypeFilter");
    if (!select) return;
    const current = select.value;
    const types = [...new Set(state.events
      .map(event => String(event?.eventType ?? event?.event_type ?? event?.sub_event_type ?? "").trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "vi"));
    select.innerHTML = '<option value="">Tất cả loại sự kiện</option>' +
      types.map(type => '<option value="' + escapeHTML(type) + '">' + escapeHTML(type) + '</option>').join("");
    if (types.includes(current)) select.value = current;
  }

  function renderJournalList(){
    const list=$("journalChapterList");if(!list||!journalProfile)return;
    if(!state.events.length){list.innerHTML='<div class="discovery-empty">Chưa có dữ liệu sự kiện từ Backend.</div>';return;}
    const term=$("journalSearch").value.trim().toLocaleLowerCase("vi");
    const typeFilter=$("journalTypeFilter")?.value || "";
    const profile=JOURNAL_VIEWPOINTS[journalProfile];
    const yearLimit=Math.max(1771,Math.min(1802,Number($("journalYearLimit")?.value||profile?.to||1802)));
    const places=profile?.places||[];
    const filtered=state.events.filter(e=>{
      const type=String(e?.eventType ?? e?.event_type ?? e?.sub_event_type ?? "");
      const year=Number(eventYear(e));
      const placeText=[e?.location,e?.location_name,e?.place,e?.historical_location,e?.modern_location,e?.region,e?.province,e?.district,e?.description,...(Array.isArray(e?.locations)?e.locations.map(loc=>loc?.name||loc?.historical_name||loc?.modern_name||""):[])].flatMap(v=>Array.isArray(v)?v:[v]).filter(Boolean).join(" ").toLocaleLowerCase("vi");
      const inProfile=!profile || (Number.isFinite(year) && year>=profile.from && year<=Math.min(profile.to,yearLimit) && places.some(place=>placeText.includes(place.toLocaleLowerCase("vi"))));
      return inProfile && (eventName(e)+" "+eventYear(e)+" "+placeText).toLocaleLowerCase("vi").includes(term) && (!typeFilter || type===typeFilter);
    });
    if(!filtered.length){list.innerHTML='<div class="discovery-empty">Không tìm thấy dấu mốc phù hợp.</div>';return;}
    const groups=new Map();filtered.forEach(e=>{const y=eventYear(e);if(!groups.has(y))groups.set(y,[]);groups.get(y).push(e);});
    list.innerHTML=[...groups.entries()].map(([year,events])=>'<section class="journal-year-group"><div class="journal-year-heading"><strong>'+escapeHTML(year)+'</strong>'+(["1771","1785","1789","1802"].includes(year)?'<span>CHƯƠNG CHÍNH</span>':'')+'</div>'+events.map(e=>{const id=eventId(e),seen=state.progress.visited.includes(id);return '<button type="button" class="journal-chapter '+(id===state.selectedEventId?'active':'')+'" data-journal-event="'+escapeHTML(id)+'"><span class="journal-chapter-mark">'+(seen?'✓':'—')+'</span><span><strong>'+escapeHTML(eventName(e))+'</strong><small>'+(seen?'Đã đọc':'Mở trang nhật ký')+'</small></span></button>';}).join("")+'</section>').join("");
  }
  function selectJournalEvent(id,animate){
    const event=state.events.find(e=>eventId(e)===id);if(!event||!journalProfile)return;
    const page=$("journalDetail"),oldIndex=state.events.findIndex(e=>eventId(e)===state.selectedEventId),newIndex=state.events.findIndex(e=>eventId(e)===id);
    const render=function(){
      state.selectedEventId=id;
      const p=JOURNAL_VIEWPOINTS[journalProfile],seen=state.progress.visited.includes(id),year=eventYear(event);
      const desc=eventDescription(event),result=event.result||event.significance||"Bản ghi hiện chưa có thông tin kết quả riêng cho sự kiện này.",significance=event.significance||"Bản ghi hiện chưa có phần đánh giá ý nghĩa riêng cho sự kiện này.";
      const key=journalProfile+":"+id,saved=journalReflections[key]||"";
      const img=event.imageUrl||event.image_url||event.image||event.thumbnail;
      const illustration=typeof img==="string"&&img?'<img src="'+escapeHTML(img)+'" alt="Tư liệu minh họa '+escapeHTML(eventName(event))+'" loading="lazy">':journalDoodle(journalProfile,year);
      page.innerHTML=
        '<div class="journal-page-topline"><span>'+escapeHTML(p.title)+'</span><span>'+(seen?'ĐÃ ĐI QUA':'TRANG MỚI')+'</span></div>'+
        '<div class="journal-page-date"><span>NĂM GHI CHÉP</span><strong>'+escapeHTML(year)+'</strong></div><h4 class="journal-page-title">'+escapeHTML(eventName(event))+'</h4>'+
        '<div class="journal-page-meta">LỜI KỂ HƯ CẤU · DỮ KIỆN LỊCH SỬ GIỮ NGUYÊN THEO TƯ LIỆU</div><div class="journal-page-illustration '+(typeof img==="string"&&img?'has-image':'has-doodle')+'">'+illustration+'</div>'+
        '<div class="journal-entry-prose"><p class="journal-entry-opening">'+escapeHTML(p.intro)+'</p><p>'+escapeHTML(p.life)+'</p><p>'+escapeHTML(p.lens)+'</p><p class="journal-fact-label">ĐIỀU ĐÃ XẢY RA</p><p>'+escapeHTML(desc)+'</p><p class="journal-fact-label">KẾT QUẢ VÀ DẤU VẾT CÒN LẠI</p><p>'+escapeHTML(result)+'</p><p class="journal-entry-closing">'+escapeHTML(p.thought)+'</p></div>'+
        '<section class="journal-reflection"><div class="journal-reflection-heading"><span>PHẦN CỦA NGƯỜI ĐỌC</span><strong>Ta nghĩ gì nếu đang ở nơi ấy?</strong></div><p>Nhân vật đã ghi lại điều họ nhìn thấy. Giờ đến lượt bạn viết suy nghĩ, cảm xúc hoặc câu hỏi của mình.</p><textarea class="journal-reflection-input" id="journalReflectionInput" rows="4" maxlength="1800" placeholder="Nếu mình sống trong thời điểm ấy, mình sẽ cảm thấy, lựa chọn hay băn khoăn điều gì?">'+escapeHTML(saved)+'</textarea><div class="journal-reflection-footer"><span id="journalReflectionStatus">'+(saved?'Cảm nhận đã được lưu trên thiết bị này.':'Cảm nhận chỉ hiển thị trong nhật ký của bạn.')+'</span><button type="button" id="saveJournalReflection">Lưu cảm nhận</button></div></section>'+
        '<button type="button" class="journal-evidence-toggle" id="journalEvidenceToggle">Soi chiếu sử liệu</button><div class="journal-history-note"><strong>ĐỐI CHIẾU LỊCH SỬ</strong><p>'+escapeHTML(significance)+'</p><small>Phần kể chuyện và cảm nhận là hư cấu; dữ kiện sự kiện lấy từ bản ghi hệ thống.</small></div>'+
        '<div class="journal-page-actions"><button type="button" id="previousChapter" '+(newIndex<=0?'disabled':'')+'>← Trang trước</button><button type="button" id="markJournalRead" '+(seen?'disabled':'')+'>'+(seen?'Đã ghi dấu':'Đánh dấu đã đọc')+'</button><button type="button" id="nextChapter" '+(newIndex>=state.events.length-1?'disabled':'')+'>Trang sau →</button></div><div class="journal-page-number">— '+(newIndex+1)+' —</div>';

      renderJournalList();$("journalProgress").textContent=String(state.progress.visited.length);$("journalPageCounter").textContent="TRANG "+(newIndex+1)+" / "+state.events.length;$("journalReadCounter").textContent=state.progress.visited.length+" dấu mốc đã đọc";
      $("previousChapter").addEventListener("click",()=>moveJournal(-1));$("nextChapter").addEventListener("click",()=>moveJournal(1));
      $("markJournalRead").addEventListener("click",()=>{if(!state.progress.visited.includes(id)){state.progress.visited.push(id);saveProgress();updateProgressViews();selectJournalEvent(id,false);}});
      $("saveJournalReflection").addEventListener("click",()=>{saveJournalReflection(id,$("journalReflectionInput").value);$("journalReflectionStatus").textContent="Đã lưu cảm nhận trên thiết bị này.";});
      $("journalReflectionInput").addEventListener("input",()=>$("journalReflectionStatus").textContent="Có thay đổi chưa lưu.");
      appendJournalConnections(id);

    };
    if(animate&&oldIndex!==-1&&oldIndex!==newIndex){const leaf=document.createElement("div");leaf.className="journal-page-leaf "+(newIndex>oldIndex?"forward":"backward");leaf.innerHTML=page.innerHTML;page.appendChild(leaf);setTimeout(()=>{render();leaf.addEventListener("animationend",()=>leaf.remove(),{once:true});setTimeout(()=>leaf.remove(),850);},35);}else render();
  }
  async function appendJournalConnections(eventIdValue) {
    const page = $("journalDetail");
    if (!page || !window.ApiClient) return;
    page.querySelectorAll(".journal-graph-connections").forEach(item => item.remove());
    const marker = document.createElement("section");
    marker.className = "journal-graph-connections";
    marker.hidden = true;
    marker.innerHTML = '<p class="discovery-loading">Đang lần theo nhân vật và tư liệu liên quan...</p>';
    page.appendChild(marker);

    try {
      const response = await window.ApiClient.get(`/api/events/${encodeURIComponent(eventIdValue)}`);
      if (state.selectedEventId !== eventIdValue || !marker.isConnected) return;
      const detail = response?.data || response || {};
      const people = Array.isArray(detail.people) ? detail.people : [];
      const sources = Array.isArray(detail.sources) ? detail.sources : [];
      marker.innerHTML = "";

      if (people.length) {
        const heading = document.createElement("h5");
        heading.textContent = "Nhân vật có liên quan";
        const list = document.createElement("div");
        list.className = "journal-related-people";
        people.forEach(person => {
          const id = person?.id || person?.person_id;
          const name = person?.name || person?.full_name;
          if (!id || !name) return;
          const link = document.createElement("a");
          link.href = `characters.html?id=${encodeURIComponent(id)}`;
          link.textContent = name;
          list.appendChild(link);
        });
        if (list.children.length) marker.append(heading, list);
      }

      if (sources.length) {
        const heading = document.createElement("h5");
        heading.textContent = "Tư liệu tham khảo";
        const list = document.createElement("ol");
        sources.forEach(source => {
          const title = source?.title || source?.name || source?.source_name;
          if (!title) return;
          const item = document.createElement("li");
          const linkValue = source.link || source.url || source.reference_url;
          if (typeof linkValue === "string") {
            try {
              const url = new URL(linkValue);
              if (["http:", "https:"].includes(url.protocol)) {
                const link = document.createElement("a");
                link.href = url.href;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = title;
                item.appendChild(link);
              }
            } catch (_) {}
          }
          if (!item.textContent) item.textContent = title;
          const meta = [source.author, source.publication_year || source.year,
            source.pages || source.page_number || source.note_page]
            .filter(value => value !== null && value !== undefined && value !== "")
            .map(value => Array.isArray(value) ? value.join(", ") : String(value));
          if (meta.length) {
            const small = document.createElement("small");
            small.textContent = meta.join(" · ");
            item.appendChild(small);
          }
          list.appendChild(item);
        });
        if (list.children.length) marker.append(heading, list);
      }

      if (!marker.children.length) {
        marker.remove();
      }
    } catch (error) {
      console.warn("[Discovery] Cannot load event connections:", error);
      marker.remove();
    }
  }

  function moveJournal(direction){const entries=[...$("journalChapterList").querySelectorAll("[data-journal-event]")];const i=entries.findIndex(item=>item.dataset.journalEvent===state.selectedEventId),next=entries[i+direction];if(next)selectJournalEvent(next.dataset.journalEvent,true);}
  let journalGenerationToken = 0;

  async function generatePersonalJournal(profileId, year) {
    const token = ++journalGenerationToken;
    const page = $("journalDetail");
    page.innerHTML = '<div class="journal-ai-loading"><span class="discovery-loading">Đang truy xuất sự kiện, bối cảnh và sử liệu từ Neo4j; sau đó mới biên soạn nhật ký...</span></div>';
    try {
      const result = await window.ApiClient.post("/api/journal/generate", {
        profile_id: profileId,
        year: Number(year)
      });
      if (token !== journalGenerationToken || profileId !== journalProfile) return;
      if (result.status !== "generated" || !Array.isArray(result.entries) || !result.entries.length) {
        page.innerHTML = '<div class="discovery-empty"><strong>Chưa đủ tư liệu để viết nhật ký cho năm này.</strong><p>' + escapeHTML(result.message || "Neo4j chưa có sự kiện phù hợp với địa bàn và mốc năm đã chọn.") + '</p><small>Hệ thống không tự dựng sự kiện khi thiếu căn cứ.</small></div>';
        return;
      }
      const entriesHtml = result.entries.map(entry => {
        const evidence = Array.isArray(entry.evidence) ? entry.evidence : [];
        const evidenceHtml = evidence.map(item => {
          const sources = Array.isArray(item.sources) ? item.sources : [];
          const sourceHtml = sources.length ? '<ul class="journal-ai-source-list">' + sources.map(source => {
            const title = source.title || source.source_id || "Nguồn tư liệu";
            const link = typeof source.link === "string" && /^https?:\/\//i.test(source.link)
              ? '<a href="' + escapeHTML(source.link) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(title) + '</a>'
              : escapeHTML(title);
            const pages = source.pages || source.page_number || source.note_page;
            return '<li>' + link + (source.author ? ' — ' + escapeHTML(source.author) : '') + (pages ? ' · ' + escapeHTML(pages) : '') + (source.source_id ? ' <small>(' + escapeHTML(source.source_id) + ')</small>' : '') + '</li>';
          }).join("") + '</ul>' : '<p class="journal-ai-no-source">Bản ghi sự kiện này chưa có quan hệ Source được truy xuất.</p>';
          const context = Array.isArray(item.historical_context) ? item.historical_context : [];
          const contextHtml = context.length ? '<div class="journal-ai-context"><strong>Bối cảnh lịch sử liên quan</strong><pre>' + escapeHTML(context.map(value => JSON.stringify(value.properties || value)).join("\n")) + '</pre></div>' : '';
          return '<article class="journal-ai-evidence-item"><strong>' + escapeHTML(item.event_name || item.event_id) + ' · ' + escapeHTML(item.year || "") + '</strong><small>' + escapeHTML(item.event_id || "") + (item.location ? ' · ' + escapeHTML(item.location) : '') + '</small>' + (item.description ? '<p>' + escapeHTML(item.description) + '</p>' : '') + sourceHtml + contextHtml + '</article>';
        }).join("");
        return '<section class="journal-ai-entry"><p>' + escapeHTML(entry.text) + '</p><details class="journal-ai-evidence"><summary>Soi chiếu sử liệu · ' + evidence.length + ' dấu mốc</summary><div class="journal-ai-evidence-body">' + evidenceHtml + '</div></details></section>';
      }).join("");
      page.innerHTML =
        '<div class="journal-page-topline"><span>' + escapeHTML(JOURNAL_VIEWPOINTS[profileId].title) + '</span><span>NHẬT KÝ TÁI DỰNG BẰNG AI</span></div>' +
        '<div class="journal-page-date"><span>MỐC NĂM ĐƯỢC CHỌN</span><strong>' + escapeHTML(result.year) + '</strong></div>' +
        '<h4 class="journal-page-title">' + escapeHTML(JOURNAL_VIEWPOINTS[profileId].label) + '</h4>' +
        '<div class="journal-page-meta">NỘI DUNG HƯ CẤU · DỮ KIỆN ĐƯỢC ĐỐI CHIẾU VỚI KNOWLEDGE GRAPH</div>' +
        '<div class="journal-ai-disclaimer">Nhân vật là hình mẫu tổng hợp hư cấu. Mỗi đoạn có mục “Soi chiếu sử liệu” để xem các sự kiện và nguồn được dùng. Những chi tiết đời tư không có trong tư liệu không được xem là sự thật lịch sử.</div>' +
        entriesHtml +
        '<div class="journal-ai-word-count">' + escapeHTML(result.word_count) + ' từ · ' + escapeHTML(result.retrieved_event_count) + ' sự kiện đã truy xuất' + (result.word_count_valid ? '' : ' · Độ dài ngoài khoảng mục tiêu') + '</div>';
    } catch (error) {
      if (token !== journalGenerationToken) return;
      page.innerHTML = '<div class="discovery-empty"><strong>Chưa thể tạo nhật ký.</strong><p>' + escapeHTML(error.message || "Không thể kết nối dịch vụ tạo nhật ký.") + '</p><small>Kiểm tra Backend, kết nối Neo4j và cấu hình Gemini rồi thử lại.</small></div>';
    }
  }

  function openJournalProfile(key){
    if(!JOURNAL_VIEWPOINTS[key])return;
    journalProfile=key;
    const profile=JOURNAL_VIEWPOINTS[key];
    $("journalCover").hidden=true;
    $("journalBookExperience").hidden=false;
    $("journalBookTitle").textContent=profile.label.toLocaleUpperCase("vi");
    $("journalSearch").value="";
    $("journalYearLimit").min=String(profile.from);
    $("journalYearLimit").max=String(profile.to);
    $("journalYearLimit").value=String(profile.to);
    state.selectedEventId=null;
    renderJournalList();
    generatePersonalJournal(key, profile.to);
  }
  function closeJournalToCover(){journalGenerationToken++;journalProfile="";state.selectedEventId=null;$("journalBookExperience").hidden=true;$("journalCover").hidden=false;}

  function getChallengeStats() {
    try {
      const saved = JSON.parse(localStorage.getItem("tay-son-su-ky.relationship-challenge.v1") || "{}");
      return {
        roundsCompleted: Math.max(0, Number(saved.roundsCompleted) || 0),
        relationsCompleted: Math.max(0, Number(saved.relationsCompleted) || 0)
      };
    } catch {
      return { roundsCompleted: 0, relationsCompleted: 0 };
    }
  }
  function getMindmapStats() {
    try { const saved=JSON.parse(localStorage.getItem("tay-son-su-ky.mindmap.v1")||"{}"); return {completedRuns:Math.max(0,Number(saved.completedRuns)||0),totalCards:Math.max(0,Number(saved.totalCards)||0)}; }
    catch { return {completedRuns:0,totalCards:0}; }
  }

  function renderAchievements() {
    const missionCount = (state.progress.lettersCompleted || []).length;
    const visitedCount = state.progress.visited.filter(id =>
      state.events.some(item => eventId(item) === id)
    ).length;
    const challengeStats = getChallengeStats();
    const mindmapStats = getMindmapStats();
    const archiveComplete = state.availableMissions.length > 0 && missionCount >= state.availableMissions.length;
    const achievements = [
      { title: "Dấu chân đầu tiên", description: "Ghi nhận dấu mốc lịch sử đầu tiên trong Nhật ký xuyên thời gian.", unlocked: visitedCount >= 1 },
      { title: "Người theo dấu thời gian", description: "Đọc và ghi nhận ít nhất 5 dấu mốc lịch sử.", unlocked: visitedCount >= 5 },
      { title: "Nhà khảo cứu", description: "Ghi nhận ít nhất 10 dấu mốc lịch sử.", unlocked: visitedCount >= 10 },
      { title: "Người lưu giữ sử liệu", description: "Ghi nhận ít nhất 20 dấu mốc lịch sử.", unlocked: visitedCount >= 20 },
      { title: "Người tìm về cội nguồn", description: "Giải mã phong thư đầu tiên trong Hộp thư bí ẩn.", unlocked: missionCount >= 1 },
      { title: "Người giải mã sử liệu", description: "Giải mã toàn bộ phong thư hiện có trong kho lưu trữ.", unlocked: archiveComplete },
      { title: "Nối mạch lịch sử", description: "Hoàn thành lượt thử thách mạng lưới đầu tiên.", unlocked: challengeStats.roundsCompleted >= 1 },
      { title: "Người kết nối", description: "Hoàn thành 3 lượt thử thách mạng lưới.", unlocked: challengeStats.roundsCompleted >= 3 },
      { title: "Bậc thầy mạng lưới", description: "Hoàn thành 10 lượt thử thách mạng lưới.", unlocked: challengeStats.roundsCompleted >= 10 },
      { title: "Mạch liên hệ vững vàng", description: "Hoàn thiện tổng cộng 50 mối quan hệ trong các lượt chơi.", unlocked: challengeStats.relationsCompleted >= 50 },
      { title: "Người dựng bản đồ", description: "Hoàn thành bản đồ tư duy lịch sử Tây Sơn lần đầu tiên.", unlocked: mindmapStats.completedRuns >= 1 },
      { title: "Người nối mạch", description: "Hoàn thành bản đồ tư duy 3 lần với các lượt xáo trộn khác nhau.", unlocked: mindmapStats.completedRuns >= 3 },
      { title: "Người đọc tư liệu", description: "Ghép đúng tổng cộng 72 mảnh nội dung trên bản đồ tư duy.", unlocked: mindmapStats.totalCards >= 72 },
      { title: "Nhà khảo cứu đa chiều", description: "Hoàn thành ít nhất 5 lượt thử thách mạng lưới và 2 lượt bản đồ tư duy.", unlocked: challengeStats.roundsCompleted >= 5 && mindmapStats.completedRuns >= 2 },
      { title: "Người kiến tạo tri thức", description: "Hoàn thành 10 lượt bản đồ tư duy và 10 lượt thử thách mạng lưới.", unlocked: mindmapStats.completedRuns >= 10 && challengeStats.roundsCompleted >= 10 }
    ];

    $("achievementList").innerHTML = achievements.map(item => `
      <article class="achievement-item ${item.unlocked ? "unlocked" : "locked"}">
        <span class="achievement-status">${item.unlocked ? "ĐÃ MỞ KHÓA" : "CHƯA MỞ KHÓA"}</span>
        <strong>${escapeHTML(item.title)}</strong>
        <p>${escapeHTML(item.description)}</p>
      </article>`).join("");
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
      if (tab.tagName === "A") return;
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

  $("journalPersonas").addEventListener("click", event => { const p=event.target.closest("[data-journal-profile]"); if(p)openJournalProfile(p.dataset.journalProfile); });
  $("journalChangeProfile").addEventListener("click", closeJournalToCover);
  $("journalChapterList").addEventListener("click", event => {
    const button = event.target.closest("[data-journal-event]");
    if (button) selectJournalEvent(button.dataset.journalEvent, true);
  });

  $("journalDetail").addEventListener("click", event => { if (event.target.closest("#journalEvidenceToggle")) { const panel = $("journalDetail").querySelector(".journal-graph-connections"); if (panel) { panel.hidden = !panel.hidden; event.target.closest("#journalEvidenceToggle").textContent = panel.hidden ? "Soi chiếu sử liệu" : "Ẩn phần đối chiếu"; } } });
  $("journalSearch").addEventListener("input", renderJournalList);
  $("journalYearLimit")?.addEventListener("change",()=>{const profile=JOURNAL_VIEWPOINTS[journalProfile];if(!profile)return;const v=Math.max(profile.from,Math.min(profile.to,Number($("journalYearLimit").value)||profile.to));$("journalYearLimit").value=String(v);state.selectedEventId=null;renderJournalList();generatePersonalJournal(journalProfile,v);});
  $("journalTypeFilter")?.addEventListener("change", renderJournalList);



  const requestedTab = new URLSearchParams(window.location.search).get("tab");
  const requestedTabMap = {
    mission: "missionPanel",
    journal: "journalPanel",
    record: "recordPanel",
    network: "relationshipPanel",
    mindmap: "mindmapPanel"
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
