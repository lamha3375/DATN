document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ui = {
    count: $("relationshipCount"), scope: $("relationshipScope"),
    anchorWrap: $("relationshipAnchorWrap"), anchorSearch: $("relationshipAnchorSearch"),
    anchorResults: $("relationshipAnchorResults"), anchorSelected: $("relationshipAnchorSelected"),
    start: $("relationshipStart"), setup: $("relationshipSetup"), setupFeedback: $("relationshipSetupFeedback"),
    game: $("relationshipGame"), result: $("relationshipResult"), progress: $("relationshipProgress"),
    clock: $("relationshipClock"), progressBar: $("relationshipProgressBar"),
    kind: $("relationshipQuestionKind"), hint: $("relationshipQuestionHint"),
    diagram: $("relationshipDiagram"), clues: $("relationshipClues"), options: $("relationshipOptions"),
    feedback: $("relationshipGameFeedback"), exit: $("relationshipExit"),
    resultText: $("relationshipResultText"), playAgain: $("relationshipPlayAgain")
  };
  if (!ui.start || !window.ApiClient) return;

  const state = { anchor: null, questions: [], index: 0, seconds: 10, timer: null, locked: false, requestedCount: 10, availableCount: 0, availabilityRequest: 0 };
  const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const shuffle = (items) => {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };
  const nodeName = (node) => {
    const p = node?.properties || {};
    return p.name || p.event_name || p.title || p.full_name || p.fullName || p.location_name || "Thực thể chưa có tên";
  };
  const nodeType = (node) => (node?.display_labels || []).join(" · ") || "Thực thể";
  const relationLabels = { PARENT_OF: "Cha/mẹ của", SPOUSE_OF: "Vợ/chồng của", SIBLING_OF: "Anh/chị/em của", GRANDPARENT_OF: "Ông/bà của", SIBLING_IN_LAW_OF: "Anh/chị/em bên vợ hoặc chồng của" };
  const stopTimer = () => { if (state.timer) window.clearInterval(state.timer); state.timer = null; };

  function showSetup(message = "") {
    stopTimer();
    ui.game.hidden = true;
    ui.result.hidden = true;
    ui.setup.hidden = false;
    ui.setupFeedback.textContent = message;
    ui.start.disabled = false;
    ui.start.textContent = "Tạo thử thách";
  }

  function updateCountBounds(available) {
    state.availableCount = Math.max(0, Number(available) || 0);
    const max = Math.min(30, state.availableCount);
    ui.count.min = "1"; ui.count.max = String(Math.max(1, max));
    ui.count.disabled = max === 0;
    ui.count.value = String(max ? Math.min(Math.max(1, Math.floor(Number(ui.count.value)||1)), max) : 1);
    const note = ui.count.parentElement.querySelector("small");
    if (note) note.textContent = max ? "Dữ liệu hiện có " + state.availableCount + " câu phù hợp; chọn từ 1 đến " + max + " câu." : "Chưa có quan hệ phù hợp trong phạm vi đang chọn.";
    ui.start.disabled = max === 0;
  }
  async function refreshAvailability() {
    const requestId = ++state.availabilityRequest;
    if (ui.scope.value === "person" && !state.anchor) {
      updateCountBounds(0);
      const note = ui.count.parentElement.querySelector("small");
      if (note) note.textContent = "Chọn nhân vật trung tâm để hệ thống thống kê số câu phù hợp.";
      return;
    }
    const params = new URLSearchParams({count:"30"});
    if (ui.scope.value === "person" && state.anchor) params.set("anchor_id", state.anchor.id);
    try {
      const response = await window.ApiClient.get("/api/graph/challenge?" + params.toString());
      if (requestId === state.availabilityRequest) updateCountBounds(response?.available_count ?? response?.questions?.length ?? 0);
    } catch (error) {
      if (requestId === state.availabilityRequest) {
        updateCountBounds(0);
        const note=ui.count.parentElement.querySelector("small"); if(note)note.textContent="Không thể đọc số quan hệ hiện có. Hãy kiểm tra Backend.";
      }
    }
  }
  function updateScope() {
    const personMode = ui.scope.value === "person";
    ui.anchorWrap.hidden = !personMode;
    if (!personMode) {
      state.anchor = null; ui.anchorSearch.value = ""; ui.anchorResults.hidden = true;
      ui.anchorSelected.textContent = "Chưa chọn nhân vật.";
    }
    refreshAvailability();
  }

  let searchDelay = null;
  ui.scope.addEventListener("change", updateScope);
  ui.anchorSearch.addEventListener("input", () => {
    window.clearTimeout(searchDelay);
    const keyword = ui.anchorSearch.value.trim();
    state.anchor = null;
    ui.anchorSelected.textContent = "Đang tìm nhân vật...";
    if (keyword.length < 2) {
      ui.anchorResults.hidden = true;
      ui.anchorSelected.textContent = "Nhập ít nhất 2 ký tự để tìm.";
      return;
    }
    searchDelay = window.setTimeout(async () => {
      try {
        const response = await window.ApiClient.get("/api/graph/search?keyword=" + encodeURIComponent(keyword) + "&entity_type=Person&limit=8");
        const rows = Array.isArray(response?.results) ? response.results : [];
        ui.anchorResults.innerHTML = rows.filter(row => row.business_id).map(row => {
          const name = nodeName({properties: row.properties});
          return '<button type="button" class="relationship-anchor-option" data-anchor-id="' + escapeHTML(row.business_id) + '" data-anchor-name="' + escapeHTML(name) + '">' + escapeHTML(name) + '</button>';
        }).join("") || '<p class="relationship-anchor-empty">Không tìm thấy nhân vật có mã định danh phù hợp.</p>';
        ui.anchorResults.hidden = false;
        ui.anchorSelected.textContent = rows.length ? "Chọn một nhân vật trong danh sách." : "Không tìm thấy nhân vật.";
      } catch (error) {
        ui.anchorResults.hidden = true;
        ui.anchorSelected.textContent = "Không thể tìm nhân vật. Hãy kiểm tra kết nối API.";
      }
    }, 250);
  });
  ui.anchorResults.addEventListener("click", (event) => {
    const button = event.target.closest("[data-anchor-id]");
    if (!button) return;
    state.anchor = { id: button.dataset.anchorId, name: button.dataset.anchorName };
    ui.anchorSearch.value = state.anchor.name;
    ui.anchorSelected.textContent = "Nhân vật trung tâm: " + state.anchor.name;
    ui.anchorResults.hidden = true;
    refreshAvailability();
  });

  function renderNode(node) {
    return '<div class="relationship-node"><span>' + escapeHTML(nodeType(node)) + '</span><strong>' + escapeHTML(nodeName(node)) + '</strong></div>';
  }

  function renderQuestion() {
    const question = state.questions[state.index];
    if (!question) return finishRound();
    state.seconds = 10;
    state.locked = false;
    ui.feedback.textContent = "";
    ui.progress.textContent = "Câu " + (state.index + 1) + "/" + state.questions.length;
    ui.progressBar.style.width = ((state.index / state.questions.length) * 100) + "%";
    ui.clock.textContent = "10";
    ui.clock.classList.remove("is-urgent");
    ui.kind.textContent = question.kind === "inference" ? "SUY LUẬN TỪ MANH MỐI" : "QUAN HỆ TRỰC TIẾP";
    ui.hint.textContent = question.kind === "inference"
      ? "Đọc chuỗi dữ kiện bên dưới rồi suy ra quan hệ giữa hai thực thể ở sơ đồ."
      : "Quan sát hai thực thể và chọn nhãn quan hệ đang bị khuyết.";
    ui.diagram.innerHTML = renderNode(question.source) +
      '<div class="relationship-missing"><span class="relationship-arrow">→</span><strong>?</strong><small>Quan hệ bị ẩn</small></div>' +
      renderNode(question.target);
    if (question.kind === "inference" && Array.isArray(question.clues) && question.clues.length) {
      ui.clues.hidden = false;
      ui.clues.innerHTML = '<strong>Manh mối được cung cấp</strong>' + question.clues.map((clue, index) =>
        '<div class="relationship-clue"><span>' + (index + 1) + '</span><p><b>' + escapeHTML(nodeName(clue.source)) + '</b> <em>' + escapeHTML(clue.relationship_label || relationLabels[clue.relationship] || clue.relationship || "Có quan hệ với") + '</em> <b>' + escapeHTML(nodeName(clue.target)) + '</b></p></div>'
      ).join("");
    } else {
      ui.clues.hidden = true;
      ui.clues.innerHTML = "";
    }
    ui.options.innerHTML = shuffle(question.options || []).map(option =>
      '<button type="button" class="relationship-option" data-answer="' + escapeHTML(option.value) + '">' + escapeHTML(option.label) + '</button>'
    ).join("");
    stopTimer();
    state.timer = window.setInterval(() => {
      state.seconds -= 1;
      ui.clock.textContent = String(state.seconds);
      if (state.seconds <= 3) ui.clock.classList.add("is-urgent");
      if (state.seconds <= 0) failRound("Hết thời gian. Lượt chơi được đưa về câu đầu tiên.");
    }, 1000);
  }

  function resetRound(message) {
    stopTimer();
    state.questions = shuffle(state.questions).map(question => ({...question, options: shuffle(question.options || [])}));
    state.index = 0;
    ui.feedback.textContent = message + " Đang xáo trộn lại sơ đồ...";
    ui.options.querySelectorAll("button").forEach(button => { button.disabled = true; });
    window.setTimeout(() => {
      if (ui.game.hidden) return;
      renderQuestion();
    }, 850);
  }

  function failRound(message) {
    if (state.locked) return;
    state.locked = true;
    stopTimer();
    resetRound(message);
  }

  function finishRound() {
    stopTimer();
    try {
      const key = "tay-son-su-ky.relationship-challenge.v1";
      const saved = JSON.parse(localStorage.getItem(key) || "{}");
      saved.roundsCompleted = Math.max(0, Number(saved.roundsCompleted) || 0) + 1;
      saved.relationsCompleted = Math.max(0, Number(saved.relationsCompleted) || 0) + state.questions.length;
      localStorage.setItem(key, JSON.stringify(saved));
    } catch (error) {
      console.warn("[RelationshipChallenge] Could not save achievement progress:", error);
    }
    ui.game.hidden = true;
    ui.result.hidden = false;
    ui.progressBar.style.width = "100%";
    ui.resultText.textContent = "Bạn đã hoàn thành " + state.questions.length + " mối quan hệ trong lượt này. Hãy thử một lượt mới với thứ tự sơ đồ và đáp án được xáo trộn.";
  }

  ui.options.addEventListener("click", (event) => {
    const button = event.target.closest("[data-answer]");
    if (!button || state.locked) return;
    const question = state.questions[state.index];
    if (button.dataset.answer !== question.answer) {
      failRound("Chưa chính xác.");
      return;
    }
    state.locked = true;
    stopTimer();
    button.classList.add("is-correct");
    ui.feedback.textContent = "Chính xác. Đang chuyển sang mối quan hệ tiếp theo...";
    window.setTimeout(() => {
      state.index += 1;
      renderQuestion();
    }, 450);
  });

  async function startChallenge() {
    if (ui.scope.value === "person" && !state.anchor) {
      ui.setupFeedback.textContent = "Hãy tìm và chọn nhân vật trung tâm trước khi bắt đầu.";
      return;
    }
    state.requestedCount = Math.max(1, Math.min(state.availableCount || 1, Math.floor(Number(ui.count.value) || 10)));
    ui.count.value = String(state.requestedCount);
    ui.start.disabled = true;
    ui.start.textContent = "Đang tạo sơ đồ...";
    ui.setupFeedback.textContent = "";
    try {
      const params = new URLSearchParams({count: String(state.requestedCount)});
      if (state.anchor) params.set("anchor_id", state.anchor.id);
      const response = await window.ApiClient.get("/api/graph/challenge?" + params.toString());
      const questions = Array.isArray(response?.questions) ? response.questions : [];
      updateCountBounds(response?.available_count ?? questions.length);
      if (!questions.length) {
        ui.setupFeedback.textContent = "Chưa có quan hệ phù hợp trong phạm vi đã chọn. Hãy thử mạng lưới tổng hợp hoặc chọn nhân vật khác.";
        return;
      }
      state.questions = shuffle(questions).map(question => ({...question, options: shuffle(question.options || [])}));
      state.index = 0;
      ui.setup.hidden = true;
      ui.result.hidden = true;
      ui.game.hidden = false;
      renderQuestion();
      if (questions.length < state.requestedCount) {
        ui.feedback.textContent = "Cơ sở dữ liệu hiện chỉ tạo được " + questions.length + "/" + state.requestedCount + " câu phù hợp.";
      }
    } catch (error) {
      ui.setupFeedback.textContent = "Không thể tạo thử thách. Kiểm tra Backend và kết nối Neo4j rồi thử lại.";
    } finally {
      ui.start.disabled = state.availableCount === 0;
      ui.start.textContent = "Tạo thử thách";
    }
  }

  ui.count.addEventListener("change",()=>{const max=Number(ui.count.max)||1;ui.count.value=String(Math.min(max,Math.max(1,Math.floor(Number(ui.count.value)||1))));});
  ui.start.addEventListener("click", startChallenge);
  ui.playAgain.addEventListener("click", () => showSetup("Lượt trước đã hoàn thành. Bạn có thể tạo lượt mới."));
  ui.exit.addEventListener("click", () => showSetup("Đã kết thúc lượt chơi."));
  updateScope();
});