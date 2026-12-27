const API_BASE = "";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => console.log("PWA Service Worker registrado"))
      .catch((err) => console.error("Error registrando SW:", err));
  });
}

let selectedDuration = 30;
let currentRoutine = null;
let currentIndex = 0;
let currentStepsValue = 0;
let tempoInterval = null;

// Control de sesión: Auto-cierre a los (duración elegida + 5 minutos de gracia)
const GRACE_MINUTES = 5;
let sessionRunning = false;
let sessionSeconds = 0;
let sessionTimerInterval = null;
let autoCloseSecondsLimit = 0;

function formatTime(totalSeconds) {
  const m = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const s = String(totalSeconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function startSessionTimer() {
  if (sessionRunning) return;
  const targetMinutes = (currentRoutine && currentRoutine.duration_min) ? currentRoutine.duration_min : selectedDuration;
  autoCloseSecondsLimit = (targetMinutes + GRACE_MINUTES) * 60;

  sessionRunning = true;
  document.getElementById("session-status").innerText = `En curso (auto-cierre: ${targetMinutes + GRACE_MINUTES} min)`;
  document.getElementById("session-status").className = "text-[10px] text-emerald-400 font-bold";
  document.getElementById("btn-start-session").innerText = "🟢 SESIÓN ACTIVA";
  document.getElementById("btn-start-session").classList.add("opacity-70");

  sessionTimerInterval = setInterval(() => {
    sessionSeconds++;
    document.getElementById("session-timer").innerText = formatTime(sessionSeconds);

    // Si alcanzó (duración de la rutina + 5 min de gracia), cierra y registra lo transcurrido
    if (sessionSeconds >= autoCloseSecondsLimit) {
      autoCompleteSessionAfterGrace(targetMinutes + GRACE_MINUTES);
    }
  }, 1000);
}

function stopSessionTimer() {
  sessionRunning = false;
  if (sessionTimerInterval) {
    clearInterval(sessionTimerInterval);
    sessionTimerInterval = null;
  }
  const btnStart = document.getElementById("btn-start-session");
  if (btnStart) {
    btnStart.innerText = "▶ INICIAR SESIÓN";
    btnStart.classList.remove("opacity-70");
  }
}

async function finishSessionManual() {
  if (!currentRoutine) return;
  const elapsedMinutes = Math.floor(sessionSeconds / 60);
  const targetMinutes = currentRoutine.duration_min || selectedDuration || 30;
  const minutesToSave = elapsedMinutes >= 1 ? elapsedMinutes : 1;

  const confirmFinish = confirm(
    `¿Deseas finalizar y validar tu sesión?\n\n` +
    `• Tiempo real transcurrido: ${formatTime(sessionSeconds)}\n` +
    `• Se guardará en tu historial: ${minutesToSave} min (de ${targetMinutes} min planificados).`
  );
  if (!confirmFinish) return;

  await saveWorkoutAndExit(minutesToSave, `¡Sesión finalizada! Se registraron ${minutesToSave} min reales en tu historial.`);
}

async function autoCompleteSessionAfterGrace(totalMinutes) {
  if (!sessionRunning || !currentRoutine) return;
  await saveWorkoutAndExit(
    totalMinutes,
    `⏱️ Se cumplieron los 5 min adicionales tras tu rutina.\nSe cerró automáticamente y se registraron ${totalMinutes} min en tu historial.`
  );
}

async function saveWorkoutAndExit(minutes, message) {
  stopSessionTimer();
  stopTempoGuide();
  try {
    await fetch(`${API_BASE}/api/v2/progress/workout-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duration_min: minutes })
    });
  } catch (e) {
    console.error("Error guardando sesión:", e);
  }
  sessionSeconds = 0;
  document.getElementById("session-timer").innerText = "00:00";
  const statusEl = document.getElementById("session-status");
  if (statusEl) {
    statusEl.innerText = "En espera";
    statusEl.className = "text-[10px] text-amber-400";
  }
  alert(message);
  openHistoryScreen();
}

function showScreen(screenId) {
  ["screen-onboarding", "screen-dashboard", "screen-player", "screen-history"].forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });
  document.getElementById(screenId).classList.remove("hidden");
  stopTempoGuide();
}

function selectDuration(min, btn) {
  selectedDuration = min;
  document.querySelectorAll(".dur-btn").forEach(b => {
    b.className = "dur-btn bg-slate-800 hover:bg-emerald-600/30 border border-slate-700 py-3 rounded-xl font-bold text-sm";
  });
  btn.className = "dur-btn bg-emerald-600 border border-emerald-400 py-3 rounded-xl font-bold text-sm";
}

function getSelectedEquipment() {
  return Array.from(document.querySelectorAll(".eq-check:checked")).map(cb => cb.value);
}

async function generateAndShowDashboard(lazyMode = false) {
  const payload = {
    duration_min: selectedDuration,
    equipment: getSelectedEquipment(),
    lazy_mode: lazyMode
  };

  try {
    const res = await fetch(`${API_BASE}/api/v2/routine/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    currentRoutine = await res.json();
    renderDashboard();
    loadProgress();
    showScreen("screen-dashboard");
  } catch (err) {
    alert("No se pudo conectar con el Backend. Asegúrate de ejecutar uvicorn en localhost:8000");
  }
}

function renderDashboard() {
  document.getElementById("dash-title").innerText = currentRoutine.title;
  document.getElementById("dash-meta").innerText = `Finisher: ${currentRoutine.finisher}`;
  const list = document.getElementById("dash-exercise-list");
  list.innerHTML = "";
  currentRoutine.exercises.forEach((ex, i) => {
    const li = document.createElement("li");
    li.className = "flex justify-between items-center bg-slate-800/60 px-3 py-2.5 rounded-lg gap-2";
    li.innerHTML = `
      <span class="truncate">${i + 1}. ${ex.name}</span>
      <div class="flex items-center gap-2 shrink-0">
        <span class="text-emerald-400 font-semibold">${ex.reps}</span>
        <button onclick="openGuideModal(${i})" class="bg-sky-500/20 hover:bg-sky-500/40 text-sky-300 px-2 py-1 rounded text-[10px] font-bold">📖 Guía</button>
      </div>
    `;
    list.appendChild(li);
  });
}

// --- CONTROL DE AGUA Y PASOS (SUMAR, RESTAR, EDITAR) ---
async function loadProgress() {
  const res = await fetch(`${API_BASE}/api/v2/progress`);
  const data = await res.json();
  updateProgressUI(data);
}

function updateProgressUI(data) {
  document.getElementById("water-count").innerText = data.water_glasses;
  document.getElementById("water-goal").innerText = data.water_goal;
  currentStepsValue = data.steps;
  document.getElementById("steps-count").innerText = data.steps.toLocaleString();
  const streakEl = document.getElementById("streak-badge");
  if (streakEl && typeof data.streak_weeks !== "undefined") {
    streakEl.innerText = `🔥 Racha: ${data.streak_weeks} sem`;
  }
}

async function addWater() {
  const res = await fetch(`${API_BASE}/api/v2/progress/water`, { method: "POST" });
  updateProgressUI(await res.json());
}

async function removeWater() {
  const res = await fetch(`${API_BASE}/api/v2/progress/water/remove`, { method: "POST" });
  updateProgressUI(await res.json());
}

async function editWaterExact() {
  const current = document.getElementById("water-count").innerText;
  const input = prompt("Ingresa la cantidad exacta de vasos de agua (0 a 30):", current);
  if (input === null) return;
  const val = parseInt(input, 10);
  if (isNaN(val) || val < 0) return;

  const res = await fetch(`${API_BASE}/api/v2/progress/water/set`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: val })
  });
  updateProgressUI(await res.json());
}

async function adjustSteps(delta) {
  const newVal = Math.max(0, currentStepsValue + delta);
  const res = await fetch(`${API_BASE}/api/v2/progress/steps/set`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: newVal })
  });
  updateProgressUI(await res.json());
}

async function editStepsExact() {
  const input = prompt("Ingresa tus pasos exactos de hoy:", currentStepsValue);
  if (input === null) return;
  const val = parseInt(input, 10);
  if (isNaN(val) || val < 0) return;

  const res = await fetch(`${API_BASE}/api/v2/progress/steps/set`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: val })
  });
  updateProgressUI(await res.json());
}

// --- MODAL DE GUÍA DE EJERCICIO CON ANIMACIÓN SVG ---
function renderExerciseAnimation(exerciseId) {
  const box = document.getElementById("modal-visual-box");
  if (!box) return;

  const styles = `
    <style>
      .fig { stroke: #34d399; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; fill: none; }
      .head { fill: #34d399; }
      .prop { stroke: #64748b; stroke-width: 4; stroke-linecap: round; fill: none; }
      .accent { stroke: #38bdf8; stroke-width: 3; stroke-dasharray: 4 3; fill: none; }

      @keyframes squatAnim { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(22px); } }
      @keyframes pushAnim { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(18px); } }
      @keyframes rowAnim { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(-10px, -18px); } }
      @keyframes pressAnim { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-28px); } }
      @keyframes plankGlow { 0%, 100% { opacity: 1; } 50% { opacity: 0.65; } }

      .anim-squat { animation: squatAnim 2.4s ease-in-out infinite; }
      .anim-push { animation: pushAnim 2.2s ease-in-out infinite; }
      .anim-row { animation: rowAnim 2.2s ease-in-out infinite; }
      .anim-press { animation: pressAnim 2.2s ease-in-out infinite; }
      .anim-plank { animation: plankGlow 1.8s ease-in-out infinite; }
    </style>
  `;

  const svgs = {
    squat_chair: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="135" x2="200" y2="135" class="prop" />
        <polyline points="45,135 45,95 85,95 85,135" class="prop" />
        <line x1="45" y1="95" x2="45" y2="55" class="prop" />
        <g class="anim-squat">
          <circle cx="120" cy="35" r="10" class="head" />
          <line x1="120" y1="45" x2="112" y2="85" class="fig" />
          <line x1="118" y1="55" x2="152" y2="62" class="fig" />
          <polyline points="112,85 135,108 125,132" class="fig" />
        </g>
        <path d="M165,45 L165,95" class="accent" />
      </svg>`,
    bulgarian_chair: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="135" x2="200" y2="135" class="prop" />
        <polyline points="35,135 35,98 72,98 72,135" class="prop" />
        <g class="anim-squat">
          <circle cx="125" cy="38" r="10" class="head" />
          <line x1="125" y1="48" x2="118" y2="85" class="fig" />
          <polyline points="118,85 145,102 145,132" class="fig" />
          <polyline points="118,85 88,95 65,96" class="fig" />
          <line x1="122" y1="58" x2="122" y2="88" class="fig" />
          <circle cx="122" cy="92" r="4" fill="#38bdf8" />
        </g>
      </svg>`,
    pushup_desk: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="135" x2="200" y2="135" class="prop" />
        <polyline points="145,135 145,82 185,82 185,135" class="prop" />
        <g class="anim-push">
          <circle cx="128" cy="48" r="9" class="head" />
          <line x1="121" y1="55" x2="55" y2="132" class="fig" />
          <line x1="115" y1="62" x2="148" y2="82" class="fig" />
        </g>
      </svg>`,
    pushup_band: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="130" x2="200" y2="130" class="prop" />
        <g class="anim-push">
          <circle cx="152" cy="78" r="9" class="head" />
          <line x1="143" y1="82" x2="55" y2="125" class="fig" />
          <polyline points="135,85 135,108 150,127" class="fig" />
          <path d="M128,82 Q142,68 152,85" class="accent" />
        </g>
      </svg>`,
    row_band: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="135" x2="200" y2="135" class="prop" />
        <circle cx="135" cy="48" r="10" class="head" />
        <line x1="127" y1="56" x2="88" y2="88" class="fig" />
        <polyline points="88,88 102,112 102,133" class="fig" />
        <g class="anim-row">
          <line x1="120" y1="62" x2="126" y2="96" class="fig" />
          <circle cx="126" cy="100" r="6" fill="#38bdf8" />
        </g>
      </svg>`,
    shoulder_press: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="135" x2="200" y2="135" class="prop" />
        <circle cx="110" cy="52" r="10" class="head" />
        <line x1="110" y1="62" x2="110" y2="100" class="fig" />
        <polyline points="96,133 110,100 124,133" class="fig" />
        <g class="anim-press">
          <polyline points="85,68 95,80 110,70 125,80 135,68" class="fig" />
          <circle cx="85" cy="64" r="5" fill="#38bdf8" />
          <circle cx="135" cy="64" r="5" fill="#38bdf8" />
        </g>
      </svg>`,
    plank_core: `
      <svg viewBox="0 0 220 150" class="w-full h-full">
        ${styles}
        <line x1="20" y1="120" x2="200" y2="120" class="prop" />
        <g class="anim-plank">
          <circle cx="162" cy="86" r="9" class="head" />
          <line x1="153" y1="90" x2="55" y2="114" class="fig" />
          <polyline points="146,92 146,116 168,116" class="fig" />
          <line x1="55" y1="114" x2="55" y2="118" class="fig" />
        </g>
        <text x="110" y="138" text-anchor="middle" fill="#38bdf8" font-size="11" font-weight="bold">MANTÉN LA LÍNEA RECTA</text>
      </svg>`
  };

  box.innerHTML = svgs[exerciseId] || svgs["squat_chair"];
}

function openGuideModal(index) {
  if (!currentRoutine || !currentRoutine.exercises[index]) return;
  const ex = currentRoutine.exercises[index];
  document.getElementById("modal-badge").innerText = `${ex.muscle || "Ejercicio"} • ${ex.difficulty || "General"}`;
  document.getElementById("modal-title").innerText = ex.name;
  document.getElementById("modal-setup").innerText = ex.setup || "Colócate en una posición estable y cómoda.";
  document.getElementById("modal-breathing").innerText = ex.breathing || "Respira de forma constante sin aguantar el aire.";
  document.getElementById("modal-ok").innerText = ex.tip_ok;
  document.getElementById("modal-err").innerText = ex.tip_err;

  const stepsEl = document.getElementById("modal-steps");
  stepsEl.innerHTML = "";
  (ex.steps || [ex.tip_ok]).forEach(step => {
    const li = document.createElement("li");
    li.innerText = step;
    stepsEl.appendChild(li);
  });

  renderExerciseAnimation(ex.id);
  document.getElementById("guide-modal").classList.remove("hidden");
}

function closeGuideModal() {
  document.getElementById("guide-modal").classList.add("hidden");
}

// --- REPRODUCTOR ---
function startWorkoutPlayer() {
  if (!currentRoutine || !currentRoutine.exercises.length) {
    generateAndShowDashboard(false);
    return;
  }
  currentIndex = 0;
  document.getElementById("session-target").innerText = `${currentRoutine.duration_min || selectedDuration} min`;
  renderPlayerExercise();
  showScreen("screen-player");
}

function renderPlayerExercise() {
  stopTempoGuide();
  const total = currentRoutine.exercises.length;
  const ex = currentRoutine.exercises[currentIndex];
  document.getElementById("player-step").innerText = `Ejercicio ${currentIndex + 1} de ${total}`;
  document.getElementById("ex-badge").innerText = ex.media_label;
  document.getElementById("ex-name").innerText = ex.name;
  document.getElementById("ex-reps").innerText = ex.reps;
  document.getElementById("ex-tip-ok").innerText = ex.tip_ok;
  document.getElementById("ex-tip-err").innerText = ex.tip_err;

  const isFirst = currentIndex === 0;
  const isLast = currentIndex === total - 1;
  document.getElementById("btn-prev-ex").disabled = isFirst;
  document.getElementById("btn-next-ex").disabled = isLast;
  document.getElementById("last-ex-banner").classList.toggle("hidden", !isLast);
}

function prevExercise() {
  if (currentIndex > 0) {
    currentIndex--;
    renderPlayerExercise();
  }
}

function nextExercise() {
  if (currentIndex < currentRoutine.exercises.length - 1) {
    currentIndex++;
    renderPlayerExercise();
  }
}

async function substituteCurrentExercise() {
  const ex = currentRoutine.exercises[currentIndex];
  const res = await fetch(`${API_BASE}/api/v2/exercise/substitute?current_id=${ex.id}&pattern=${ex.pattern}`, {
    method: "POST"
  });
  const newEx = await res.json();
  currentRoutine.exercises[currentIndex] = newEx;
  renderPlayerExercise();
}

// --- HISTORIAL (SEMANA / MES / AÑO) Y REINICIO ---
function openHistoryScreen() {
  showScreen("screen-history");
  const firstBtn = document.querySelector(".period-btn");
  loadHistory("week", firstBtn);
}

async function loadHistory(period, btnEl) {
  document.querySelectorAll(".period-btn").forEach(b => {
    b.className = "period-btn text-slate-400 hover:text-white py-2 rounded-lg";
  });
  if (btnEl) {
    btnEl.className = "period-btn bg-emerald-600 text-white py-2 rounded-lg";
  }

  const res = await fetch(`${API_BASE}/api/v2/history?period=${period}`);
  const data = await res.json();

  const metaEl = document.getElementById("hist-meta-date");
  if (metaEl && data.program_start_date) {
    metaEl.innerText = `Año ${data.year} • ${data.current_month} (Sem ${data.current_week_of_month}) • Inicio: ${data.program_start_date}`;
  }

  document.getElementById("hist-total-min").innerText = `${data.summary.total_minutes} min`;
  document.getElementById("hist-avg-water").innerText = `${data.summary.avg_water} v/día`;
  document.getElementById("hist-avg-steps").innerText = data.summary.avg_steps.toLocaleString();

  // Gráfica de barras
  const chart = document.getElementById("hist-chart");
  chart.innerHTML = "";
  const maxMin = Math.max(10, ...data.items.map(i => i.minutes));

  data.items.forEach(item => {
    const pct = Math.max(4, Math.round((item.minutes / maxMin) * 100));
    const col = document.createElement("div");
    col.className = "flex-1 flex flex-col items-center gap-1 h-full justify-end";
    col.innerHTML = `
      <span class="text-[9px] text-slate-400">${item.minutes > 0 ? item.minutes : ""}</span>
      <div class="w-full rounded-t-md ${item.minutes > 0 ? "bg-emerald-500" : "bg-slate-800"}" style="height: ${pct}%"></div>
      <span class="text-[9px] text-slate-400">${item.label}</span>
    `;
    chart.appendChild(col);
  });

  // Tabla
  const tbody = document.getElementById("hist-table-body");
  tbody.innerHTML = "";
  data.items.forEach(item => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="py-2 font-semibold text-slate-200">${item.label}</td>
      <td class="py-2 text-emerald-400">${item.minutes} min</td>
      <td class="py-2 text-sky-400">${item.water} vasos</td>
      <td class="py-2 text-right text-amber-300">${item.steps.toLocaleString()}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function resetIndicators() {
  const ok = confirm(
    "¿Deseas reiniciar los indicadores del año actual?\n\n" +
    "• Se pondrán en 0 los minutos, agua y pasos de este año.\n" +
    "• Los años anteriores se mantienen guardados."
  );
  if (!ok) return;

  try {
    const res = await fetch(`${API_BASE}/api/v2/progress/reset?scope=year`, {
      method: "POST"
    });
    const data = await res.json();
    updateProgressUI(data);
    const activeBtn = document.querySelector(".period-btn.bg-emerald-600") || document.querySelector(".period-btn");
    loadHistory("year", activeBtn);
    alert("Indicadores del año reiniciados a 0.");
  } catch (err) {
    alert("No se pudo conectar con el Backend para reiniciar los datos.");
  }
}

// --- TEMPO VISUAL ---
function toggleTempoGuide() {
  if (tempoInterval) {
    stopTempoGuide();
    return;
  }
  const ex = currentRoutine.exercises[currentIndex];
  const phases = [
    { name: "BAJA LENTO", dur: ex.tempo.down || 3, scale: "scale-75", color: "#0284c7" },
    { name: "SOSTÉN", dur: ex.tempo.hold || 1, scale: "scale-75", color: "#d97706" },
    { name: "SUBE", dur: ex.tempo.up || 1, scale: "scale-110", color: "#10b981" }
  ];

  let pIdx = 0;
  let counter = phases[0].dur;
  const circle = document.getElementById("tempo-circle");
  const phaseEl = document.getElementById("tempo-phase");
  const secEl = document.getElementById("tempo-sec");
  document.getElementById("btn-tempo").innerText = "⏸ Detener Guía de Tempo";

  function tick() {
    const p = phases[pIdx];
    phaseEl.innerText = p.name;
    secEl.innerText = counter;
    circle.className = `tempo-circle w-36 h-36 rounded-full border-4 flex flex-col items-center justify-center shadow-lg ${p.scale}`;
    circle.style.borderColor = p.color;
    circle.style.backgroundColor = `${p.color}33`;

    counter--;
    if (counter <= 0) {
      pIdx = (pIdx + 1) % phases.length;
      counter = phases[pIdx].dur;
    }
  }

  tick();
  tempoInterval = setInterval(tick, 1000);
}

function stopTempoGuide() {
  if (tempoInterval) {
    clearInterval(tempoInterval);
    tempoInterval = null;
  }
  const phaseEl = document.getElementById("tempo-phase");
  if (phaseEl) {
    phaseEl.innerText = "LISTO";
    document.getElementById("tempo-sec").innerText = "--";
    document.getElementById("btn-tempo").innerText = "▶ Activar Guía de Tempo";
    const circle = document.getElementById("tempo-circle");
    circle.className = "tempo-circle w-36 h-36 rounded-full bg-emerald-500/20 border-4 border-emerald-400 flex flex-col items-center justify-center shadow-lg";
    circle.style.borderColor = "";
    circle.style.backgroundColor = "";
  }
}