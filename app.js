let robotIp = localStorage.getItem("firebot_ip") || "10.38.169.195";
let isPilot = true;
let currentAuto = true;
let currentPump = false;
let currentFire = false;
let currentSector = "None";

let audioCtx = null;
let sirenArmed = false;
let sirenPlaying = false;
let firstCapture = true;
let statusTimer = null;

window.onload = function() {
  document.getElementById("robotIpInput").value = robotIp;
  if (robotIp) connectToRobot();
};

function saveAndConnect() {
  const inputVal = document.getElementById("robotIpInput").value.trim().replace("http://", "").replace("/", "");
  if (!inputVal) return alert("Please enter the IP address printed in Serial Monitor.");
  robotIp = inputVal;
  localStorage.setItem("firebot_ip", robotIp);
  connectToRobot();
}

function connectToRobot() {
  document.getElementById("liveImg").src = `http://${robotIp}:81/stream`;
  document.getElementById("syncText").innerText = `Connected directly to http://${robotIp}`;
  if (statusTimer) clearInterval(statusTimer);
  statusTimer = setInterval(pollDirectStatus, 1000);
  pollDirectStatus();
}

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

function sendApi(endpoint) {
  if (!isPilot || !robotIp) return;
  fetch(`http://${robotIp}${endpoint}`)
    .then(() => pollDirectStatus())
    .catch(err => console.error("Direct command error:", err));
}

function sendDrive(direction) {
  sendApi(`/move?dir=${direction}`);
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

async function captureAndSaveEvent() {
  if (!robotIp) return alert("Connect to robot IP first!");
  try {
    const res = await fetch(`http://${robotIp}/capture`);
    const blob = await res.blob();
    const imgUrl = URL.createObjectURL(blob);

    const now = new Date();
    const stamp = now.toLocaleTimeString();
    const fileTag = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const statusLabel = currentFire ? "FIRE_" + currentSector : "CLEAR";

    const link = document.createElement("a");
    link.href = imgUrl;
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
    item.innerHTML = `<img src="${imgUrl}"><div><strong>${statusLabel}</strong></div><div class="event-time">${stamp}</div>`;
    list.prepend(item);
  } catch (err) {
    alert("Could not capture photo. Check Wi-Fi connection to robot.");
  }
}

async function pollDirectStatus() {
  if (!robotIp) return;
  try {
    const res = await fetch(`http://${robotIp}/status`);
    const data = await res.json();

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
  } catch (err) {
    document.getElementById("fireBadge").innerText = "Offline / Check IP";
    document.getElementById("fireBadge").className = "badge";
  }
}
