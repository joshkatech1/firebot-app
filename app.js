const BROKER_URL  = "wss://broker.emqx.io:8084/mqtt";
const TOPIC_CMD   = "joshkatech/firebot9921/cmd";
const TOPIC_LIVE  = "joshkatech/firebot9921/live";

let isPilot = true;
let currentAuto = true;
let currentPump = false;
let currentFire = false;
let currentSector = "None";

let audioCtx = null;
let sirenArmed = false;
let sirenPlaying = false;
let firstCapture = true;

const client = mqtt.connect(BROKER_URL, {
  clientId: "WebApp_FireBot_" + Math.random().toString(16).substr(2, 6),
  clean: true,
  reconnectPeriod: 2000
});

client.on("connect", () => {
  document.getElementById("syncText").innerText = "Broker Connected! Waiting for robot...";
  document.getElementById("connTag").innerText = "● EMQX ONLINE";
  document.getElementById("connTag").style.color = "#00e676";
  client.subscribe(TOPIC_LIVE);
});

client.on("error", (err) => {
  document.getElementById("syncText").innerText = "Broker Error: " + err.message;
  document.getElementById("connTag").innerText = "● ERROR";
  document.getElementById("connTag").style.color = "#ff5252";
});

client.on("offline", () => {
  document.getElementById("syncText").innerText = "Broker Offline - Reconnecting...";
  document.getElementById("connTag").innerText = "● OFFLINE";
  document.getElementById("connTag").style.color = "#ff5252";
});

client.on("message", (topic, message) => {
  if (topic === TOPIC_LIVE) {
    try {
      const data = JSON.parse(message.toString());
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
    } catch (e) {
      console.error("Parse error:", e);
    }
  }
});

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

function sendCommand(payloadObj) {
  if (!isPilot) return;
  if (!client.connected) {
    document.getElementById("syncText").innerText = "Cannot send command - Broker not connected!";
    return;
  }
  client.publish(TOPIC_CMD, JSON.stringify(payloadObj));
  document.getElementById("syncText").innerText = "Sent: " + JSON.stringify(payloadObj);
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
