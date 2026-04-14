const STORAGE_KEYS = {
  stats: "simulatore-quiz-stats-v2",
  activeSession: "simulatore-quiz-active-session-v2",
  preferences: "simulatore-quiz-preferences-v2"
};

const state = {
  questions: [],
  filtered: [],
  browserLimit: 30,
  activeSession: null,
  timerId: null,
  config: null
};

function getConfig() {
  const body = document.body;
  return {
    page: body?.dataset.page || "home",
    category: body?.dataset.category || "all",
    questionsPath: body?.dataset.questionsPath || "./data/questions.json"
  };
}

function defaultStats() {
  return {
    version: 2,
    totals: {
      seen: 0,
      answered: 0,
      correct: 0,
      wrong: 0,
      blank: 0,
      sessions: 0,
      practiceSessions: 0,
      simulationSessions: 0
    },
    byQuestion: {},
    byCategory: {},
    recentSessions: []
  };
}

function defaultPreferences() {
  return {
    category: "all",
    pool: "all",
    search: "",
    count: 20,
    mode: "practice",
    time: 30,
    scoreCorrect: 1,
    penaltyWrong: 0.33,
    penaltyBlank: 0
  };
}

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function loadStats() {
  const stats = readStorage(STORAGE_KEYS.stats, defaultStats());
  stats.totals = { ...defaultStats().totals, ...(stats.totals || {}) };
  stats.byQuestion = stats.byQuestion || {};
  stats.byCategory = stats.byCategory || {};
  stats.recentSessions = Array.isArray(stats.recentSessions) ? stats.recentSessions : [];
  return stats;
}

function saveStats(stats) {
  writeStorage(STORAGE_KEYS.stats, stats);
}

function loadPreferences() {
  return { ...defaultPreferences(), ...readStorage(STORAGE_KEYS.preferences, defaultPreferences()) };
}

function savePreferences(value) {
  writeStorage(STORAGE_KEYS.preferences, value);
}

function readActiveSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.activeSession);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveActiveSession(session) {
  localStorage.setItem(STORAGE_KEYS.activeSession, JSON.stringify(session));
}

function clearActiveSession() {
  localStorage.removeItem(STORAGE_KEYS.activeSession);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatNumber(value) {
  const num = Number(value || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.00$/, "");
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function shuffle(array) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getOptionKeys(raw) {
  return ["A", "B", "C", "D", "E", "F"].filter((key) => {
    const value = raw[key];
    return value !== undefined && value !== null && String(value).trim() !== "";
  });
}

function normalizeQuestion(raw) {
  const optionKeys = getOptionKeys(raw);
  const options = optionKeys.map((key) => ({ key, text: String(raw[key]).trim() }));
  const correctKey = String(raw?.risposta_corretta || optionKeys[0] || "A").trim().toUpperCase();

  return {
    id: `q-${Number(raw?.numero || 0)}`,
    number: Number(raw?.numero || 0),
    category: String(raw?.materia || "Generale").trim(),
    question: String(raw?.domanda || "").trim(),
    options,
    correctKey,
    source: String(raw?.fonte || "").trim()
  };
}

function loadQuestionMap() {
  return new Map(state.questions.map((q) => [q.id, q]));
}

function uniqueCategories() {
  return [...new Set(state.questions.map((q) => q.category))].sort((a, b) => a.localeCompare(b, "it"));
}

function getQuestionStats(questionId) {
  return loadStats().byQuestion[questionId] || { seen: 0, correct: 0, wrong: 0, blank: 0, answered: 0 };
}

function getCategoryStats(category) {
  return loadStats().byCategory[category] || { seen: 0, correct: 0, wrong: 0, blank: 0, answered: 0 };
}

function fillCategorySelect(currentCategory) {
  const select = document.querySelector("#filter-category");
  if (!select) return;
  const categories = uniqueCategories();
  const isLocked = currentCategory && currentCategory !== "all";
  if (isLocked) {
    select.innerHTML = `<option value="${escapeHtml(currentCategory)}">${escapeHtml(currentCategory)}</option>`;
    select.value = currentCategory;
    select.disabled = true;
    return;
  }
  const current = select.value || "all";
  select.innerHTML = `<option value="all">Tutte le materie</option>` +
    categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
  select.value = categories.includes(current) ? current : "all";
}

function readCurrentFilters() {
  const config = getConfig();
  return {
    category: config.category !== "all"
      ? config.category
      : document.querySelector("#filter-category")?.value || "all",
    pool: document.querySelector("#filter-pool")?.value || "all",
    search: (document.querySelector("#filter-search")?.value || "").trim(),
    count: clampNumber(document.querySelector("#quiz-count")?.value, 1, state.questions.length, 20),
    mode: document.querySelector("#quiz-mode")?.value || "practice",
    time: clampNumber(document.querySelector("#quiz-time")?.value, 0, 240, 30),
    scoreCorrect: parseFloat(document.querySelector("#score-correct")?.value || "1") || 0,
    penaltyWrong: parseFloat(document.querySelector("#penalty-wrong")?.value || "0") || 0,
    penaltyBlank: parseFloat(document.querySelector("#penalty-blank")?.value || "0") || 0
  };
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

function applyFilters(filters) {
  const search = filters.search.toLowerCase();
  const stats = loadStats();
  return state.questions.filter((question) => {
    if (filters.category !== "all" && question.category !== filters.category) return false;

    if (search) {
      const haystack = `${question.number} ${question.category} ${question.question} ${question.options.map((option) => option.text).join(" ")} ${question.source}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    const record = stats.byQuestion[question.id];
    switch (filters.pool) {
      case "wrong-only":
        return Boolean(record && record.wrong > 0);
      case "unseen-only":
        return !record || record.seen === 0;
      case "correct-only":
        return Boolean(record && record.correct > 0);
      case "never-correct":
        return Boolean(record && record.seen > 0 && record.correct === 0);
      case "all":
      default:
        return true;
    }
  });
}

function updatePoolAvailability() {
  const filters = readCurrentFilters();
  state.filtered = applyFilters(filters);
  const hint = document.querySelector("[data-pool-size]");
  if (hint) {
    hint.textContent = `Pool disponibile: ${state.filtered.length} domande`;
  }
  const countInput = document.querySelector("#quiz-count");
  if (countInput) {
    countInput.max = String(Math.max(state.filtered.length, 1));
    if (Number(countInput.value) > state.filtered.length && state.filtered.length > 0) {
      countInput.value = String(state.filtered.length);
    }
  }
  renderQuestionBrowser();
}

function setFormFromPreferences() {
  const prefs = loadPreferences();
  const config = getConfig();

  const categorySelect = document.querySelector("#filter-category");
  const poolSelect = document.querySelector("#filter-pool");
  const searchInput = document.querySelector("#filter-search");
  const countInput = document.querySelector("#quiz-count");
  const modeSelect = document.querySelector("#quiz-mode");
  const timeInput = document.querySelector("#quiz-time");
  const scoreCorrectInput = document.querySelector("#score-correct");
  const penaltyWrongInput = document.querySelector("#penalty-wrong");
  const penaltyBlankInput = document.querySelector("#penalty-blank");

  if (categorySelect && !categorySelect.disabled) categorySelect.value = prefs.category || "all";
  if (poolSelect) poolSelect.value = prefs.pool || "all";
  if (searchInput) searchInput.value = prefs.search || "";
  if (countInput) countInput.value = String(prefs.count || 20);
  if (modeSelect) modeSelect.value = prefs.mode || "practice";
  if (timeInput) timeInput.value = String(prefs.time ?? 30);
  if (scoreCorrectInput) scoreCorrectInput.value = String(prefs.scoreCorrect ?? 1);
  if (penaltyWrongInput) penaltyWrongInput.value = String(prefs.penaltyWrong ?? 0.33);
  if (penaltyBlankInput) penaltyBlankInput.value = String(prefs.penaltyBlank ?? 0);

  if (config.category !== "all" && categorySelect) {
    categorySelect.value = config.category;
  }
}

function persistCurrentPreferences() {
  const filters = readCurrentFilters();
  savePreferences(filters);
}

function renderStats() {
  const stats = loadStats();
  const totals = stats.totals;
  const accuracy = totals.answered ? Math.round((totals.correct / totals.answered) * 100) : 0;
  const questionsWithErrors = Object.values(stats.byQuestion).filter((item) => item.wrong > 0).length;
  const mappings = {
    seen: totals.seen,
    correct: totals.correct,
    wrong: totals.wrong,
    accuracy: `${accuracy}%`,
    sessions: totals.sessions,
    "questions-with-errors": questionsWithErrors
  };
  Object.entries(mappings).forEach(([key, value]) => {
    const node = document.querySelector(`[data-stat='${key}']`);
    if (node) node.textContent = String(value);
  });
}

function getQuestionHistoryLine(question) {
  const record = getQuestionStats(question.id);
  if (!record.seen) return `<span class="pill subtle">Mai vista</span>`;
  const parts = [
    `<span class="pill">${record.seen} sessioni</span>`,
    `<span class="pill subtle">${record.correct} corrette</span>`,
    `<span class="pill subtle">${record.wrong} errate</span>`
  ];
  if (record.blank > 0) parts.push(`<span class="pill subtle">${record.blank} blank</span>`);
  return parts.join("");
}

function renderQuestionBrowser() {
  const list = document.querySelector("[data-question-list]");
  const count = document.querySelector("[data-results-count]");
  const empty = document.querySelector("[data-empty-state]");
  const moreButton = document.querySelector("[data-action='more-browser']");
  if (!list) return;

  if (count) count.textContent = `${state.filtered.length} domande`;
  if (!state.filtered.length) {
    list.innerHTML = "";
    if (empty) empty.hidden = false;
    if (moreButton) moreButton.hidden = true;
    return;
  }

  if (empty) empty.hidden = true;
  const visible = state.filtered.slice(0, state.browserLimit);
  list.innerHTML = visible.map((question) => {
    const correctOption = question.options.find((option) => option.key === question.correctKey);
    return `
      <article class="catalog-card">
        <div class="question-top">
          <div>
            <div class="question-meta">
              <span class="pill">${escapeHtml(question.category)}</span>
              <span class="pill subtle">Quesito ${question.number}</span>
            </div>
            <h3>${escapeHtml(question.question)}</h3>
          </div>
        </div>
        <div class="status-line">${getQuestionHistoryLine(question)}</div>
        <ol type="A">
          ${question.options.map((option) => `<li>${escapeHtml(option.text)}</li>`).join("")}
        </ol>
        <details>
          <summary>Mostra risposta corretta e fonte</summary>
          <div class="feedback-box good">
            <strong>Risposta corretta:</strong> ${escapeHtml(question.correctKey)} — ${escapeHtml(correctOption?.text || "N/D")}<br>
            <span class="muted">${escapeHtml(question.source || "Fonte non disponibile")}</span>
          </div>
        </details>
      </article>
    `;
  }).join("");

  if (moreButton) {
    moreButton.hidden = state.filtered.length <= state.browserLimit;
  }
}

function renderWeakAreas() {
  const wrap = document.querySelector("[data-weak-areas]");
  const empty = document.querySelector("[data-weak-empty]");
  const table = document.querySelector("[data-weak-table]");
  if (!wrap || !table) return;

  const records = Object.values(loadStats().byQuestion)
    .filter((item) => item.wrong > 0)
    .sort((a, b) => b.wrong - a.wrong || b.seen - a.seen)
    .slice(0, 8);

  if (!records.length) {
    wrap.hidden = true;
    if (empty) empty.hidden = false;
    table.innerHTML = "";
    return;
  }

  wrap.hidden = false;
  if (empty) empty.hidden = true;
  table.innerHTML = records.map((item) => `
    <tr>
      <td>${escapeHtml(item.category || "—")}</td>
      <td>${escapeHtml(item.question || "—")}</td>
      <td>${item.seen || 0}</td>
      <td>${item.wrong || 0}</td>
    </tr>
  `).join("");
}

function renderCategoryPerformance() {
  const container = document.querySelector("[data-category-performance]");
  if (!container) return;
  const categories = uniqueCategories();
  container.innerHTML = categories.map((category) => {
    const stats = getCategoryStats(category);
    const accuracy = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0;
    return `
      <article class="performance-item">
        <div class="performance-top">
          <strong>${escapeHtml(category)}</strong>
          <span class="pill subtle">${accuracy}%</span>
        </div>
        <div class="mini-progress"><span style="width:${accuracy}%"></span></div>
        <div class="meta-list" style="margin-top:10px">
          <span class="pill subtle">${stats.correct || 0} corrette</span>
          <span class="pill subtle">${stats.wrong || 0} errate</span>
          <span class="pill subtle">${stats.blank || 0} blank</span>
        </div>
      </article>
    `;
  }).join("");
}

function renderHistory() {
  const tbody = document.querySelector("[data-session-history]");
  if (!tbody) return;
  const sessions = loadStats().recentSessions.slice(0, 12);
  if (!sessions.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">Nessuna sessione conclusa per ora.</td></tr>`;
    return;
  }
  tbody.innerHTML = sessions.map((session) => `
    <tr>
      <td>${formatDateTime(session.completedAt)}</td>
      <td>${session.mode === "simulation" ? "Simulazione" : "Allenamento"}</td>
      <td>${escapeHtml(session.categoryLabel || "Tutte")}</td>
      <td>${session.totalQuestions}</td>
      <td>${session.correct}</td>
      <td>${session.wrong}</td>
      <td>${session.blank}</td>
      <td>${formatNumber(session.score)} / ${formatNumber(session.maxScore)}</td>
    </tr>
  `).join("");
}

function validateActiveSession() {
  const session = readActiveSession();
  if (!session) return null;
  const map = loadQuestionMap();
  const validIds = (session.questionIds || []).filter((id) => map.has(id));
  if (!validIds.length) {
    clearActiveSession();
    return null;
  }
  session.questionIds = validIds;
  session.answers = session.answers || {};
  session.currentIndex = Math.min(session.currentIndex || 0, validIds.length - 1);
  return session;
}

function getRemainingSeconds(session) {
  if (!session || !session.expiresAt) return null;
  return Math.ceil((session.expiresAt - Date.now()) / 1000);
}

function renderResumePanel() {
  const panel = document.querySelector("[data-resume-panel]");
  const content = document.querySelector("[data-resume-content]");
  if (!panel || !content) return;

  const session = state.activeSession;
  if (!session) {
    panel.hidden = true;
    content.innerHTML = "";
    return;
  }

  const remaining = getRemainingSeconds(session);
  const remainingText = remaining === null
    ? "senza timer"
    : remaining > 0
      ? `${formatDuration(remaining)} rimanenti`
      : "tempo scaduto";

  panel.hidden = false;
  content.innerHTML = `
    <div>
      <strong>Sessione in sospeso trovata</strong>
      <div class="muted">
        ${session.mode === "simulation" ? "Simulazione concorso" : "Allenamento"} ·
        ${escapeHtml(session.categoryLabel || "Tutte le materie")} ·
        ${session.questionIds.length} domande ·
        ${remainingText}
      </div>
    </div>
    <div class="summary-actions">
      <button class="button small" data-action="resume-session">Riprendi sessione</button>
      <button class="button secondary small" data-action="discard-session">Scarta sessione</button>
    </div>
  `;
  content.querySelector("[data-action='resume-session']")?.addEventListener("click", () => renderSession());
  content.querySelector("[data-action='discard-session']")?.addEventListener("click", () => {
    if (confirm("Vuoi davvero eliminare la sessione salvata localmente?")) {
      state.activeSession = null;
      clearActiveSession();
      stopTimer();
      renderResumePanel();
      renderSession();
    }
  });
}

function buildSession(filters) {
  const source = applyFilters(filters);
  const available = shuffle(source).slice(0, Math.min(filters.count, source.length));
  if (!available.length) return null;

  const now = Date.now();
  const expiresAt = filters.mode === "simulation" && filters.time > 0 ? now + filters.time * 60 * 1000 : null;
  return {
    id: `session-${now}`,
    mode: filters.mode,
    categoryLabel: filters.category === "all" ? "Tutte le materie" : filters.category,
    pool: filters.pool,
    search: filters.search,
    questionIds: available.map((question) => question.id),
    currentIndex: 0,
    answers: {},
    createdAt: now,
    startedAt: now,
    expiresAt,
    config: {
      count: available.length,
      time: filters.time,
      scoreCorrect: filters.scoreCorrect,
      penaltyWrong: filters.penaltyWrong,
      penaltyBlank: filters.penaltyBlank
    }
  };
}

function startSession() {
  const filters = readCurrentFilters();
  persistCurrentPreferences();
  const available = applyFilters(filters);
  if (!available.length) {
    alert("Con i filtri attuali non ci sono domande disponibili per creare una sessione.");
    return;
  }
  const session = buildSession(filters);
  if (!session) return;
  state.activeSession = session;
  saveActiveSession(session);
  renderResumePanel();
  renderSession();
}

function getQuestionBySessionIndex(index) {
  const questionId = state.activeSession?.questionIds?.[index];
  return state.questions.find((question) => question.id === questionId);
}

function getSessionMetrics(session) {
  const metrics = { answered: 0, blank: 0, correct: 0, wrong: 0 };
  if (!session) return metrics;
  const map = loadQuestionMap();

  session.questionIds.forEach((questionId) => {
    const question = map.get(questionId);
    const answer = session.answers?.[questionId];
    if (!question) return;
    if (!answer || !answer.selectedKey) {
      metrics.blank += 1;
      return;
    }
    metrics.answered += 1;
    if (String(answer.selectedKey).toUpperCase() === question.correctKey) {
      metrics.correct += 1;
    } else {
      metrics.wrong += 1;
    }
  });

  return metrics;
}

function getCurrentQuestionAnswer(questionId) {
  return state.activeSession?.answers?.[questionId] || null;
}

function selectAnswer(key) {
  const question = getQuestionBySessionIndex(state.activeSession.currentIndex);
  if (!question) return;
  const current = getCurrentQuestionAnswer(question.id) || {};
  if (state.activeSession.mode === "practice" && current.locked) return;
  state.activeSession.answers[question.id] = {
    ...current,
    selectedKey: key,
    updatedAt: Date.now()
  };
  saveActiveSession(state.activeSession);
  renderSession();
}

function clearAnswer() {
  const question = getQuestionBySessionIndex(state.activeSession.currentIndex);
  if (!question) return;
  const current = getCurrentQuestionAnswer(question.id) || {};
  if (state.activeSession.mode === "practice" && current.locked) return;
  state.activeSession.answers[question.id] = {
    ...current,
    selectedKey: null,
    updatedAt: Date.now()
  };
  saveActiveSession(state.activeSession);
  renderSession();
}

function lockPracticeAnswer(asBlank = false) {
  const question = getQuestionBySessionIndex(state.activeSession.currentIndex);
  if (!question) return;
  const current = getCurrentQuestionAnswer(question.id) || {};
  const selectedKey = asBlank ? null : current.selectedKey || null;
  state.activeSession.answers[question.id] = {
    ...current,
    selectedKey,
    locked: true,
    revealed: true,
    updatedAt: Date.now()
  };
  saveActiveSession(state.activeSession);
  renderSession();
}

function goToQuestion(index) {
  if (!state.activeSession) return;
  state.activeSession.currentIndex = Math.min(Math.max(index, 0), state.activeSession.questionIds.length - 1);
  saveActiveSession(state.activeSession);
  renderSession();
}

function stopTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function ensureTimer() {
  stopTimer();
  if (!state.activeSession || state.activeSession.mode !== "simulation" || !state.activeSession.expiresAt) return;
  state.timerId = window.setInterval(() => {
    const remaining = getRemainingSeconds(state.activeSession);
    const timeNode = document.querySelector("[data-session-timer]");
    if (timeNode) timeNode.textContent = formatDuration(Math.max(0, remaining || 0));
    const timerBox = document.querySelector("[data-timer-box]");
    if (timerBox) {
      timerBox.classList.toggle("warning", remaining !== null && remaining <= 300 && remaining > 60);
      timerBox.classList.toggle("danger", remaining !== null && remaining <= 60);
    }
    if (remaining !== null && remaining <= 0) {
      finishSession("timeout");
    }
  }, 1000);
}

function renderPalette(session) {
  return session.questionIds.map((questionId, index) => {
    const answer = session.answers?.[questionId];
    const question = state.questions.find((item) => item.id === questionId);
    let className = "";
    if (index === session.currentIndex) className += " current";
    if (answer?.selectedKey) className += " answered";
    if (session.mode === "practice" && answer?.locked) {
      className += answer.selectedKey === question.correctKey ? " correct" : (answer.selectedKey ? " wrong" : " blank");
    }
    return `<button type="button" class="${className.trim()}" data-action="goto-question" data-index="${index}">${index + 1}</button>`;
  }).join("");
}

function renderQuestionOptions(session, question, answer) {
  return question.options.map((option) => {
    let className = "option-button";
    if (answer?.selectedKey === option.key) className += " selected";
    if (session.mode === "practice" && answer?.locked) {
      if (option.key === question.correctKey) className += " correct";
      else if (answer.selectedKey === option.key) className += " wrong";
      className += " disabled";
    }
    return `
      <button type="button" class="${className}" data-action="select-answer" data-key="${option.key}">
        <strong>${option.key}.</strong> ${escapeHtml(option.text)}
      </button>
    `;
  }).join("");
}

function renderPracticeFeedback(question, answer) {
  if (!answer?.locked) return "";
  if (!answer.selectedKey) {
    return `<div class="feedback-box warn"><strong>Risposta lasciata in bianco.</strong><br><span class="muted">La risposta corretta è ${escapeHtml(question.correctKey)}.</span></div>`;
  }
  const correctOption = question.options.find((option) => option.key === question.correctKey);
  const isCorrect = answer.selectedKey === question.correctKey;
  return `
    <div class="feedback-box ${isCorrect ? "good" : "bad"}">
      <strong>${isCorrect ? "Corretto." : "Non corretto."}</strong><br>
      <span class="muted">Risposta esatta: ${escapeHtml(question.correctKey)} — ${escapeHtml(correctOption?.text || "")}</span><br>
      <span class="muted">${escapeHtml(question.source || "Fonte non disponibile")}</span>
    </div>
  `;
}

function renderQuestionActions(session, question, answer) {
  const isLast = session.currentIndex === session.questionIds.length - 1;
  if (session.mode === "practice") {
    if (answer?.locked) {
      return `
        <div class="question-actions">
          <div class="summary-actions">
            <button class="button secondary small" data-action="prev-question">Domanda precedente</button>
            ${!isLast ? `<button class="button small" data-action="next-question">Domanda successiva</button>` : `<button class="button small" data-action="finish-session">Vai al risultato finale</button>`}
          </div>
          <button class="button ghost small" data-action="finish-session">Termina sessione</button>
        </div>
      `;
    }
    return `
      <div class="question-actions">
        <div class="summary-actions">
          <button class="button small" data-action="lock-answer">Conferma risposta</button>
          <button class="button secondary small" data-action="lock-blank">Lascia in bianco</button>
        </div>
        <div class="summary-actions">
          <button class="button ghost small" data-action="prev-question">Precedente</button>
          <button class="button ghost small" data-action="next-question">Salta</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="question-actions">
      <div class="summary-actions">
        <button class="button secondary small" data-action="clear-answer">Pulisci risposta</button>
        <button class="button ghost small" data-action="prev-question">Precedente</button>
        <button class="button ghost small" data-action="next-question">Successiva</button>
      </div>
      <button class="button small" data-action="finish-session">Concludi simulazione</button>
    </div>
  `;
}

function renderSession() {
  const shell = document.querySelector("[data-session-shell]");
  const empty = document.querySelector("[data-session-empty]");
  if (!shell) return;

  const session = state.activeSession;
  if (!session) {
    if (empty) empty.hidden = false;
    shell.innerHTML = "";
    stopTimer();
    return;
  }

  const remaining = getRemainingSeconds(session);
  if (session.mode === "simulation" && remaining !== null && remaining <= 0) {
    finishSession("timeout");
    return;
  }

  if (empty) empty.hidden = true;
  const question = getQuestionBySessionIndex(session.currentIndex);
  if (!question) {
    shell.innerHTML = `<div class="notice">Impossibile caricare il quesito corrente.</div>`;
    return;
  }

  const answer = getCurrentQuestionAnswer(question.id);
  const metrics = getSessionMetrics(session);
  const progress = Math.round(((session.currentIndex + 1) / session.questionIds.length) * 100);
  const currentScore = (
    metrics.correct * session.config.scoreCorrect
    - metrics.wrong * session.config.penaltyWrong
    - metrics.blank * session.config.penaltyBlank
  );

  shell.innerHTML = `
    <div class="session-header">
      <div class="session-title">
        <span class="section-kicker">${session.mode === "simulation" ? "Simulazione concorso" : "Allenamento"}</span>
        <h2>${escapeHtml(session.categoryLabel || "Tutte le materie")}</h2>
        <div class="meta-list">
          <span class="pill">${session.questionIds.length} domande</span>
          <span class="pill subtle">Pool: ${escapeHtml(poolLabel(session.pool))}</span>
        </div>
      </div>
      <div class="summary-grid">
        <div class="timer-box ${remaining !== null && remaining <= 60 ? "danger" : (remaining !== null && remaining <= 300 ? "warning" : "")}" data-timer-box>
          <span class="stat-label">Tempo residuo</span>
          <strong data-session-timer>${remaining === null ? "—" : formatDuration(Math.max(0, remaining))}</strong>
        </div>
        <div class="score-box">
          <span class="stat-label">Punteggio stimato</span>
          <strong>${formatNumber(currentScore)}</strong>
        </div>
      </div>
    </div>

    <div class="progress-wrap">
      <div class="progress-bar"><span style="width:${progress}%"></span></div>
      <div class="progress-meta">
        <span>Domanda ${session.currentIndex + 1} di ${session.questionIds.length}</span>
        <span>${metrics.correct} corrette · ${metrics.wrong} errate · ${metrics.blank} blank</span>
      </div>
    </div>

    <div class="palette" aria-label="Navigazione domande">
      ${renderPalette(session)}
    </div>

    <article class="question-card">
      <div class="question-top">
        <div>
          <div class="question-meta">
            <span class="pill">${escapeHtml(question.category)}</span>
            <span class="pill subtle">Quesito ${question.number}</span>
            ${question.source ? `<span class="pill subtle">${escapeHtml(question.source)}</span>` : ""}
          </div>
          <h3>${escapeHtml(question.question)}</h3>
        </div>
      </div>

      <div class="options-grid">
        ${renderQuestionOptions(session, question, answer)}
      </div>

      ${renderPracticeFeedback(question, answer)}
      ${renderQuestionActions(session, question, answer)}
    </article>
  `;

  shell.querySelectorAll("[data-action='goto-question']").forEach((button) => {
    button.addEventListener("click", () => goToQuestion(Number(button.dataset.index)));
  });
  shell.querySelectorAll("[data-action='select-answer']").forEach((button) => {
    button.addEventListener("click", () => selectAnswer(button.dataset.key));
  });
  shell.querySelector("[data-action='clear-answer']")?.addEventListener("click", clearAnswer);
  shell.querySelector("[data-action='lock-answer']")?.addEventListener("click", () => {
    const current = getCurrentQuestionAnswer(question.id);
    if (!current?.selectedKey) {
      alert("Seleziona prima una risposta oppure usa il pulsante 'Lascia in bianco'.");
      return;
    }
    lockPracticeAnswer(false);
  });
  shell.querySelector("[data-action='lock-blank']")?.addEventListener("click", () => lockPracticeAnswer(true));
  shell.querySelector("[data-action='prev-question']")?.addEventListener("click", () => goToQuestion(session.currentIndex - 1));
  shell.querySelector("[data-action='next-question']")?.addEventListener("click", () => goToQuestion(session.currentIndex + 1));
  shell.querySelector("[data-action='finish-session']")?.addEventListener("click", () => {
    if (confirm("Vuoi concludere la sessione attuale?")) {
      finishSession("completed");
    }
  });

  ensureTimer();
}

function poolLabel(pool) {
  switch (pool) {
    case "wrong-only": return "solo sbagliate";
    case "unseen-only": return "solo mai viste";
    case "correct-only": return "solo corrette";
    case "never-correct": return "mai corrette";
    case "all":
    default: return "tutte";
  }
}

function finalizeSession(reason = "completed") {
  const session = state.activeSession;
  if (!session) return null;

  const map = loadQuestionMap();
  const stats = loadStats();
  const results = [];
  let score = 0;

  session.questionIds.forEach((questionId) => {
    const question = map.get(questionId);
    if (!question) return;
    const answer = session.answers?.[questionId] || {};
    let outcome = "blank";
    if (answer.selectedKey) {
      outcome = String(answer.selectedKey).toUpperCase() === question.correctKey ? "correct" : "wrong";
    }

    const record = stats.byQuestion[questionId] || {
      seen: 0,
      answered: 0,
      correct: 0,
      wrong: 0,
      blank: 0,
      category: question.category,
      question: question.question,
      source: question.source
    };
    record.seen += 1;
    if (answer.selectedKey) record.answered += 1;
    record[outcome] += 1;
    record.category = question.category;
    record.question = question.question;
    record.source = question.source;
    record.lastSeenAt = Date.now();
    record.lastResult = outcome;
    stats.byQuestion[questionId] = record;

    const categoryRecord = stats.byCategory[question.category] || {
      seen: 0,
      answered: 0,
      correct: 0,
      wrong: 0,
      blank: 0
    };
    categoryRecord.seen += 1;
    if (answer.selectedKey) categoryRecord.answered += 1;
    categoryRecord[outcome] += 1;
    stats.byCategory[question.category] = categoryRecord;

    if (outcome === "correct") score += session.config.scoreCorrect;
    if (outcome === "wrong") score -= session.config.penaltyWrong;
    if (outcome === "blank") score -= session.config.penaltyBlank;

    results.push({
      questionId,
      outcome,
      selectedKey: answer.selectedKey || null,
      correctKey: question.correctKey,
      question: question.question,
      category: question.category
    });
  });

  stats.totals.sessions += 1;
  stats.totals[session.mode === "simulation" ? "simulationSessions" : "practiceSessions"] += 1;
  results.forEach((result) => {
    stats.totals.seen += 1;
    if (result.selectedKey) stats.totals.answered += 1;
    stats.totals[result.outcome] += 1;
  });

  const summary = {
    id: session.id,
    mode: session.mode,
    categoryLabel: session.categoryLabel,
    totalQuestions: session.questionIds.length,
    correct: results.filter((item) => item.outcome === "correct").length,
    wrong: results.filter((item) => item.outcome === "wrong").length,
    blank: results.filter((item) => item.outcome === "blank").length,
    score,
    maxScore: session.questionIds.length * session.config.scoreCorrect,
    completedAt: Date.now(),
    reason,
    results,
    config: session.config
  };

  stats.recentSessions.unshift({
    id: summary.id,
    mode: summary.mode,
    categoryLabel: summary.categoryLabel,
    totalQuestions: summary.totalQuestions,
    correct: summary.correct,
    wrong: summary.wrong,
    blank: summary.blank,
    score: summary.score,
    maxScore: summary.maxScore,
    completedAt: summary.completedAt
  });
  stats.recentSessions = stats.recentSessions.slice(0, 25);

  saveStats(stats);
  clearActiveSession();
  state.activeSession = null;
  stopTimer();
  renderStats();
  renderWeakAreas();
  renderCategoryPerformance();
  renderHistory();
  renderResumePanel();
  return summary;
}

function renderSummary(summary) {
  const shell = document.querySelector("[data-session-shell]");
  const empty = document.querySelector("[data-session-empty]");
  if (!shell) return;
  if (empty) empty.hidden = true;

  const accuracy = summary.totalQuestions ? Math.round((summary.correct / summary.totalQuestions) * 100) : 0;
  const headline = summary.reason === "timeout"
    ? "Tempo scaduto: simulazione chiusa automaticamente."
    : accuracy >= 70
      ? "Buon risultato."
      : "Sessione conclusa. C’è ancora margine di miglioramento.";

  const wrongPreview = summary.results.filter((item) => item.outcome !== "correct").slice(0, 6);
  shell.innerHTML = `
    <article class="glass-card">
      <span class="section-kicker">${summary.mode === "simulation" ? "Risultato simulazione" : "Risultato allenamento"}</span>
      <h2 style="margin-top:10px">${headline}</h2>
      <div class="summary-grid" style="margin-top:18px">
        <span class="answer-chip">${summary.totalQuestions} domande</span>
        <span class="answer-chip">${summary.correct} corrette</span>
        <span class="answer-chip">${summary.wrong} errate</span>
        <span class="answer-chip">${summary.blank} blank</span>
        <span class="answer-chip">${accuracy}% accuratezza</span>
        <span class="answer-chip">${formatNumber(summary.score)} / ${formatNumber(summary.maxScore)} punti</span>
      </div>

      <div class="feedback-box ${accuracy >= 70 ? "good" : "bad"}" style="margin-top:18px">
        <strong>Punteggio finale:</strong> ${formatNumber(summary.score)} punti<br>
        <span class="muted">Corretta +${formatNumber(summary.config.scoreCorrect)} · Errata -${formatNumber(summary.config.penaltyWrong)} · Non data -${formatNumber(summary.config.penaltyBlank)}</span>
      </div>

      ${wrongPreview.length ? `
        <div class="feedback-box warn">
          <strong>Prime domande da ripassare</strong>
          <ul class="bullet-list">
            ${wrongPreview.map((item) => `<li>${escapeHtml(item.category)} — ${escapeHtml(item.question)}</li>`).join("")}
          </ul>
        </div>` : ""}

      <div class="summary-actions" style="margin-top:18px">
        <button class="button" data-action="restart-last">Nuova sessione con gli stessi filtri</button>
        <button class="button secondary" data-action="wrong-only-next">Avvia solo sulle sbagliate</button>
      </div>
    </article>
  `;
  shell.querySelector("[data-action='restart-last']")?.addEventListener("click", startSession);
  shell.querySelector("[data-action='wrong-only-next']")?.addEventListener("click", () => {
    const pool = document.querySelector("#filter-pool");
    if (pool) pool.value = "wrong-only";
    updatePoolAvailability();
    startSession();
  });
}

function finishSession(reason = "completed") {
  const summary = finalizeSession(reason);
  if (summary) renderSummary(summary);
}

function attachFormEvents() {
  [
    "#filter-category",
    "#filter-pool",
    "#filter-search",
    "#quiz-count",
    "#quiz-mode",
    "#quiz-time",
    "#score-correct",
    "#penalty-wrong",
    "#penalty-blank"
  ].forEach((selector) => {
    const node = document.querySelector(selector);
    if (!node) return;
    const eventName = selector === "#filter-search" ? "input" : "change";
    node.addEventListener(eventName, () => {
      persistCurrentPreferences();
      updatePoolAvailability();
    });
  });

  document.querySelector("[data-action='start-session']")?.addEventListener("click", startSession);
  document.querySelector("[data-action='reset-filters']")?.addEventListener("click", () => {
    const config = getConfig();
    const defaults = defaultPreferences();

    const categorySelect = document.querySelector("#filter-category");
    if (categorySelect && !categorySelect.disabled) categorySelect.value = defaults.category;
    const poolSelect = document.querySelector("#filter-pool");
    if (poolSelect) poolSelect.value = defaults.pool;
    const searchInput = document.querySelector("#filter-search");
    if (searchInput) searchInput.value = defaults.search;
    const countInput = document.querySelector("#quiz-count");
    if (countInput) countInput.value = String(defaults.count);
    const modeSelect = document.querySelector("#quiz-mode");
    if (modeSelect) modeSelect.value = defaults.mode;
    const timeInput = document.querySelector("#quiz-time");
    if (timeInput) timeInput.value = String(defaults.time);
    const scoreCorrectInput = document.querySelector("#score-correct");
    if (scoreCorrectInput) scoreCorrectInput.value = String(defaults.scoreCorrect);
    const penaltyWrongInput = document.querySelector("#penalty-wrong");
    if (penaltyWrongInput) penaltyWrongInput.value = String(defaults.penaltyWrong);
    const penaltyBlankInput = document.querySelector("#penalty-blank");
    if (penaltyBlankInput) penaltyBlankInput.value = String(defaults.penaltyBlank);

    if (config.category !== "all" && categorySelect) categorySelect.value = config.category;
    persistCurrentPreferences();
    state.browserLimit = 30;
    updatePoolAvailability();
  });

  document.querySelector("[data-action='clear-progress']")?.addEventListener("click", () => {
    const confirmed = confirm("Vuoi azzerare completamente progressi, storico e sessione locale salvata in questo browser?");
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEYS.stats);
    localStorage.removeItem(STORAGE_KEYS.activeSession);
    localStorage.removeItem(STORAGE_KEYS.preferences);
    state.activeSession = null;
    stopTimer();
    renderResumePanel();
    renderSession();
    renderStats();
    renderWeakAreas();
    renderCategoryPerformance();
    renderHistory();
    setFormFromPreferences();
    updatePoolAvailability();
  });

  document.querySelector("[data-action='more-browser']")?.addEventListener("click", () => {
    state.browserLimit += 30;
    renderQuestionBrowser();
  });
}

function injectCanonicalUrl() {
  const canonical = document.querySelector("link[rel='canonical']");
  const ogUrl = document.querySelector("meta[property='og:url']");
  const currentUrl = window.location.href.split("#")[0];
  if (canonical) canonical.href = currentUrl;
  if (ogUrl) ogUrl.content = currentUrl;
}

async function init() {
  injectCanonicalUrl();
  const config = getConfig();

  try {
    const response = await fetch(config.questionsPath);
    const raw = await response.json();
    if (!Array.isArray(raw)) throw new Error("Il dataset JSON deve essere un array di domande.");
    state.questions = raw
      .map(normalizeQuestion)
      .filter((item) => item.number > 0 && item.question && item.options.length >= 2)
      .sort((a, b) => a.number - b.number || a.category.localeCompare(b.category, "it"));
  } catch (error) {
    console.error("Errore nel caricamento delle domande", error);
    const empty = document.querySelector("[data-session-shell]");
    if (empty) {
      empty.innerHTML = `<div class="notice">Impossibile caricare il dataset JSON. Verifica il percorso del file e la configurazione di GitHub Pages.</div>`;
    }
    return;
  }

  fillCategorySelect(config.category);
  setFormFromPreferences();
  attachFormEvents();

  state.activeSession = validateActiveSession();
  renderResumePanel();
  renderSession();
  renderStats();
  renderWeakAreas();
  renderCategoryPerformance();
  renderHistory();
  updatePoolAvailability();
}

document.addEventListener("DOMContentLoaded", init);
