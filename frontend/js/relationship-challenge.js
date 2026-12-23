document.addEventListener("DOMContentLoaded", () => {
  const root = document.getElementById("relationshipChallenge");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const state = { people: [], questions: [], index: 0, timer: null, seconds: 10, active: false, best: 0 };
  const storageKey = "tay-son-su-ky.relationship-challenge.v1";
  try { state.best = Number(localStorage.getItem(storageKey) || 0); } catch (_) {}

  const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[ch]);
  const shuffle = (items) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const showStatus = (message, type = "info") => {
    $("rcStatus").className = "rc-status " + type;
    $("rcStatus").textContent = message;
    $("rcStatus").hidden = !message;
  };
  async function loadPeople() {
    $("rcPerson").innerHTML = '<option value="">Đang tải nhân vật...</option>';
    try {
      const result = await window.ApiClient.get("/api/relationship-challenge/people");
      state.people = result.data || [];
      $("rcPerson").innerHTML = '<option value="">Chọn nhân vật trung tâm</option>' +
        state.people.map(p => '<option value="' + escapeHTML(p.node_id) + '">' + escapeHTML(p.name) + '</option>').join("");
      if (!state.people.length) showStatus("Neo4j chưa có nhân vật phù hợp (Person/NhanVat có trường name).", "warning");
    } catch (error) {
      $("rcPerson").innerHTML = '<option value="">Không tải được nhân vật</option>';
      showStatus(error.message, "error");
    }
  }
  function stopTimer() { if (state.timer) clearInterval(state.timer); state.timer = null; }
  function updateTimer() {
    $("rcTimer").textContent = state.seconds + "s";
    $("rcTimerBar").style.width = (state.seconds / 10 * 100) + "%";
    $("rcTimerBar").classList.toggle("urgent", state.seconds <= 3);
  }
  function startTimer() {
    stopTimer(); state.seconds = 10; updateTimer();
    state.timer = setInterval(() => {
      state.seconds -= 1; updateTimer();
      if (state.seconds <= 0) failRound("Hết thời gian. Lượt chơi được đưa về câu đầu tiên.");
    }, 1000);
  }
  function renderQuestion() {
    const q = state.questions[state.index];
    if (!q) return finishRound();
    $("rcQuestionCount").textContent = (state.index + 1) + " / " + state.questions.length;
    $("rcProgress").style.width = (state.index / state.questions.length * 100) + "%";
    $("rcCenterName").textContent = state.centerName;
    $("rcTargetName").textContent = q.target;
    $("rcClues").innerHTML = q.clues.map(clue => "<li>" + escapeHTML(clue) + "</li>").join("");
    $("rcQuestionType").textContent = q.kind === "inference" ? "SUY LUẬN QUAN HỆ ẨN" : "QUAN HỆ TRỰC TIẾP";
    $("rcOptions").innerHTML = shuffle(q.options).map(option =>
      '<button type="button" class="rc-option" data-answer="' + escapeHTML(option.value) + '">' +
      escapeHTML(option.label) + "</button>"
    ).join("");
    $("rcInferenceNote").hidden = !q.inference_note;
    $("rcInferenceNote").textContent = q.inference_note || "";
    startTimer();
  }
  function failRound(reason) {
    if (!state.active) return;
    state.active = false; stopTimer();
    $("rcOptions").querySelectorAll("button").forEach(button => button.disabled = true);
    showStatus(reason + " Tiến độ đã trở về 0. Hãy bắt đầu lại; thứ tự câu hỏi sẽ được xáo trộn.", "error");
    $("rcRestart").hidden = false;
    $("rcNext").hidden = true;
    $("rcProgress").style.width = "0%";
    $("rcQuestionCount").textContent = "0 / " + state.questions.length;
  }
  function finishRound() {
    state.active = false; stopTimer();
    const score = state.questions.length;
    if (score > state.best) {
      state.best = score;
      try { localStorage.setItem(storageKey, String(score)); } catch (_) {}
    }
    $("rcChallengeBody").hidden = true;
    $("rcComplete").hidden = false;
    $("rcCompleteText").textContent = "Bạn đã hoàn thành " + score + " câu liên tiếp. Thành tích tốt nhất: " + state.best + " câu.";
  }
  async function startRound() {
    stopTimer();
    const nodeId = $("rcPerson").value;
    if (!nodeId) return showStatus("Hãy chọn một nhân vật trung tâm trước.", "warning");
    const count = Number($("rcCount").value);
    const mode = $("rcMode").value;
    $("rcStart").disabled = true;
    showStatus("Đang tạo thử thách từ các quan hệ trong Neo4j...", "info");
    try {
      const result = await window.ApiClient.get("/api/relationship-challenge/questions", { node_id: nodeId, count, mode });
      state.questions = result.data || [];
      state.centerName = result.center;
      if (!state.questions.length) throw new Error("Không có câu hỏi phù hợp.");
      state.questions = shuffle(state.questions);
      state.index = 0; state.active = true;
      $("rcSetup").hidden = true; $("rcChallengeBody").hidden = false; $("rcComplete").hidden = true;
      $("rcRestart").hidden = true; $("rcNext").hidden = true;
      showStatus("", "info");
      renderQuestion();
    } catch (error) { showStatus(error.message, "error"); }
    finally { $("rcStart").disabled = false; }
  }
  $("rcOptions").addEventListener("click", event => {
    const button = event.target.closest("[data-answer]");
    if (!button || !state.active) return;
    const q = state.questions[state.index];
    stopTimer();
    $("rcOptions").querySelectorAll("button").forEach(item => item.disabled = true);
    if (button.dataset.answer !== q.relation) {
      button.classList.add("incorrect");
      failRound("Chưa chính xác.");
      return;
    }
    button.classList.add("correct");
    state.index += 1;
    if (state.index >= state.questions.length) {
      setTimeout(finishRound, 450);
    } else {
      $("rcNext").hidden = false;
      $("rcNext").focus();
    }
  });
  $("rcNext").addEventListener("click", () => { if (state.active) { $("rcNext").hidden = true; renderQuestion(); } });
  $("rcStart").addEventListener("click", startRound);
  $("rcRestart").addEventListener("click", () => {
    $("rcSetup").hidden = false; $("rcChallengeBody").hidden = true; $("rcComplete").hidden = true;
    $("rcRestart").hidden = true; showStatus("Lượt mới sẽ được xáo trộn lại.", "info");
  });
  $("rcPlayAgain").addEventListener("click", () => {
    $("rcSetup").hidden = false; $("rcChallengeBody").hidden = true; $("rcComplete").hidden = true;
    startRound();
  });
  $("rcSearch").addEventListener("input", async () => {
    const term = $("rcSearch").value.trim();
    if (term.length < 2) return;
    try {
      const result = await window.ApiClient.get("/api/relationship-challenge/people", { keyword: term });
      const current = $("rcPerson").value;
      $("rcPerson").innerHTML = '<option value="">Chọn nhân vật trung tâm</option>' +
        result.data.map(p => '<option value="' + escapeHTML(p.node_id) + '">' + escapeHTML(p.name) + '</option>').join("");
      if (result.data.some(p => p.node_id === current)) $("rcPerson").value = current;
    } catch (_) {}
  });
  $("rcBest").textContent = state.best + " câu";
  loadPeople();
});
