const BASE_URL = "https://firefighterrobot-default-rtdb.firebaseio.com";
const LIVE_URL = BASE_URL + "/robot_live.json";
const CMD_URL  = BASE_URL + "/robot_cmd.json";

let isPilot = true;
let currentAuto = true;
let currentPump = false;
let currentFire = false;
let currentSector = "None";

let audioCtx = null;
let sirenArmed = false;
let sirenPlaying = false;
let firstCapture = true;
let lastDirSent = "";

function toggleRole() {
  isPilot = !isPilot;
  const btn = document.getElementById("roleBtn");
  const panel = document.getElementById("pilotPanel");
  if (isPilot) {
    btn.innerText = "Mode: PILOT (Controls ON)";
    btn.className = "role-btn role-pilot";
    panel.classList.remove("hidden");
  } else {
    btn.innerText = "Mode: VIEW-ONLY (Locked)";
    btn.className = "role-btn";
    panel.classList.add("hidden");
  }
}

// Fire-and-forget fast command sender (never blocks UI)
function sendCommand(payloadObj) {
  if (!isPilot) return;
  payloadObj.ts = Date.now();
  fetch(CMD_URL, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payloadObj)
  }).catch(() => {});
}

function sendDrive(direction) {
  if (direction === lastDirSent && direction !== "S") return;
  lastDirSent = direction;
  sendCommand({ dir: direction });
  document.getElementById("syncText").innerText = "Drive: " + direction;
}

function toggleAutoMode() {
  currentAuto = !currentAuto;
  sendCommand({ auto: currentAuto });
  updateControlButtons();
}

function togglePump() {
  currentPump = !currentPump;
  sendCommand({ pump: currentPump });
  updateControlButtons();
}

function updateControlButtons() {
  const mBtn = document.getElementById("modeBtn");
  mBtn.innerText = "Fire Mode: " + (currentAuto ? "AUTO" : "MANUAL");
  mBtn.className = "action-btn " + (currentAuto ? "btn-auto" : "btn-manual");

  const pBtn = document.getElementById("pumpBtn");
  pBtn.innerText = "💧 Pump: " + (currentPump ? "ON" : "OFF");
}

function armSiren() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  sirenArmed = true;
  const btn = document.getElementById("sirenBtn");
  btn.innerText = "🔊 Fire Siren Armed & Active";
  btn.classList.add("siren-armed");
}

function playSiren() {
  if (!sirenArmed || sirenPlaying) return;
  sirenPlaying = true;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sawtooth";
  gain.gain.value = 0.25;
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();

  let high = true;
  const interval = setInterval(() => {
    osc.frequency.setValueAtTime(high ? 960 : 680, audioCtx.currentTime);
    high = !high;
  }, 250);

  setTimeout(() => {
    clearInterval(interval);
    osc.stop();
    osc.disconnect();
    sirenPlaying = false;
  }, 2200);
}

function captureAndSaveEvent() {
  const img = document.getElementById("liveImg");
  if (!img.src || !img.src.startsWith("data:image")) {
    alert("Waiting for camera image from robot...");
    return;
  }

  const now = new Date();
  const stamp = now.toLocaleTimeString();
  const fileTag = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const statusLabel = currentFire ? "FIRE_" + currentSector : "CLEAR";

  const link = document.createElement("a");
  link.href = img.src;
  link.download = `FireBot_${statusLabel}_${fileTag}.jpg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  const list = document.getElementById("eventList");
  if (firstCapture) {
    list.innerHTML = "";
    firstCapture = false;
  }
  const item = document.createElement("div");
  item.className = "event-item";
  item.innerHTML = `<img src="${img.src}"><div><strong>${statusLabel}</strong></div><div class="event-time">${stamp}</div>`;
  list.prepend(item);
}

// ==========================================
// REAL-TIME PUSH STREAM (ZERO POLLING DELAY)
// ==========================================
function startLiveStream() {
  const evtSource = new EventSource(LIVE_URL);

  evtSource.onopen = () => {
    document.getElementById("connTag").innerText = "● REAL-TIME STREAM";
    document.getElementById("connTag").style.color = "#00e676";
  };

  evtSource.addEventListener("put", (e) => {
    const parsed = JSON.parse(e.data);
    if (parsed && parsed.data) applyRobotUpdate(parsed.data);
  });

  evtSource.addEventListener("patch", (e) => {
    const parsed = JSON.parse(e.data);
    if (parsed && parsed.data) applyRobotUpdate(parsed.data);
  });

  evtSource.onerror = () => {
    document.getElementById("connTag").innerText = "● RECONNECTING";
    document.getElementById("connTag").style.color = "#ff5252";
  };
}

function applyRobotUpdate(data) {
  if (data.image) document.getElementById("liveImg").src = data.image;

  if (typeof data.fire !== "undefined") currentFire = !!data.fire;
  if (typeof data.sector !== "undefined") currentSector = data.sector || "None";
  if (typeof data.pump !== "undefined") currentPump = !!data.pump;
  if (typeof data.auto !== "undefined") currentAuto = !!data.auto;

  const fBadge = document.getElementById("fireBadge");
  if (currentFire) {
    fBadge.innerText = "🚨 FIRE (" + currentSector + ")";
    fBadge.className = "badge fire-active";
    playSiren();
  } else {
    fBadge.innerText = "✅ AREA CLEAR";
    fBadge.className = "badge area-safe";
  }

  const pBadge = document.getElementById("pumpBadge");
  pBadge.innerText = currentPump ? "💧 PUMP: ON" : "💧 PUMP: OFF";
  pBadge.style.background = currentPump ? "#d35400" : "#1e232d";

  updateControlButtons();
  document.getElementById("syncText").innerText = "Live Frame: " + new Date().toLocaleTimeString();
}

startLiveStream();
