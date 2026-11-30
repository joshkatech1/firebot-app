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

async function sendCommand(payloadObj) {
  if (!isPilot) return;
  payloadObj.ts = Date.now();
  try {
    const res = await fetch(CMD_URL, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadObj)
    });
    if (res.ok) {
      document.getElementById("syncText").innerText = "Command Sent: " + JSON.stringify(payloadObj);
    }
  } catch (e) {
    document.getElementById("syncText").innerText = "Send Error: Check phone internet";
  }
}

function sendDrive(direction) {
  sendCommand({ dir: direction });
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

async function pollLiveStatus() {
  try {
    const res = await fetch(LIVE_URL + "?t=" + Date.now());
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    document.getElementById("connTag").innerText = "● CLOUD ONLINE";
    document.getElementById("connTag").style.color = "#00e676";

    if (!data) {
      document.getElementById("syncText").innerText = "Cloud Online! Waiting for robot to power on...";
      return;
    }

    if (data.image) document.getElementById("liveImg").src = data.image;

    currentFire = !!data.fire;
    currentSector = data.sector || "None";
    currentPump = !!data.pump;
    currentAuto = !!data.auto;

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
    document.getElementById("syncText").innerText = "Global Live Sync: " + new Date().toLocaleTimeString();
  } catch (err) {
    document.getElementById("connTag").innerText = "● OFFLINE";
    document.getElementById("connTag").style.color = "#ff5252";
    document.getElementById("syncText").innerText = "Connection Error: " + err.message;
  }
}

setInterval(pollLiveStatus, 2000);
pollLiveStatus();
