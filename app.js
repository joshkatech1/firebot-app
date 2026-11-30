const WS_URL     = "wss://test.mosquitto.org:8081/mqtt";
const TOPIC_CMD  = "joshkatech/firebot9921/cmd";
const TOPIC_LIVE = "joshkatech/firebot9921/live";

let isPilot = true;
let currentAuto = true;
let currentPump = false;
let currentFire = false;
let currentSector = "None";

let audioCtx = null;
let sirenArmed = false;
let sirenPlaying = false;
let firstCapture = true;
let ws = null;
let mqttReady = false;
let pingTimer = null;

// ==========================================
// BUILT-IN ZERO-CDN MQTT WEBSOCKET ENGINE
// ==========================================
function encodeVarLen(len) {
  const bytes = [];
  do {
    let digit = len % 128;
    len = Math.floor(len / 128);
    if (len > 0) digit |= 0x80;
    bytes.push(digit);
  } while (len > 0);
  return bytes;
}

function encodeStr(str) {
  const enc = new TextEncoder().encode(str);
  return [(enc.length >> 8) & 0xff, enc.length & 0xff, ...enc];
}

function connectCloud() {
  document.getElementById("syncText").innerText = "Connecting to Global Cloud...";
  ws = new WebSocket(WS_URL, "mqtt");
  ws.binaryType = "arraybuffer";

  ws.onopen = () => {
    const clientId = "WebFire_" + Math.random().toString(16).slice(2, 8);
    const payload = [0x00, 0x04, 77, 81, 84, 84, 0x04, 0x02, 0x00, 60, ...encodeStr(clientId)];
    ws.send(new Uint8Array([0x10, ...encodeVarLen(payload.length), ...payload]));
  };

  ws.onmessage = (evt) => {
    const buf = new Uint8Array(evt.data);
    const type = buf[0] >> 4;

    // CONNACK (Broker accepted connection)
    if (type === 2) {
      mqttReady = true;
      document.getElementById("syncText").innerText = "Cloud Connected! Waiting for robot...";
      document.getElementById("connTag").innerText = "● CLOUD ONLINE";
      document.getElementById("connTag").style.color = "#00e676";
      document.getElementById("fireBadge").innerText = "Waiting for Robot...";

      // Subscribe to live camera topic
      const subPayload = [0x00, 0x01, ...encodeStr(TOPIC_LIVE), 0x00];
      ws.send(new Uint8Array([0x82, ...encodeVarLen(subPayload.length), ...subPayload]));

      // Keep connection alive every 25s
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === 1) ws.send(new Uint8Array([0xC0, 0x00]));
      }, 25000);
    }

    // PUBLISH (Incoming live camera & sensor packet from robot)
    if (type === 3) {
      let idx = 1, mult = 1, remLen = 0, byte;
      do {
        byte = buf[idx++];
        remLen += (byte & 127) * mult;
        mult *= 128;
      } while ((byte & 128) !== 0);

      const topicLen = (buf[idx] << 8) | buf[idx + 1];
      idx += 2 + topicLen;
      if ((buf[0] & 0x06) > 0) idx += 2; // Skip packet ID if QoS > 0

      const msgStr = new TextDecoder().decode(buf.slice(idx));
      handleRobotData(msgStr);
    }
  };

  ws.onclose = () => {
    mqttReady = false;
    document.getElementById("connTag").innerText = "● RECONNECTING";
    document.getElementById("connTag").style.color = "#ff5252";
    document.getElementById("syncText").innerText = "Cloud disconnected - retrying in 3s...";
    setTimeout(connectCloud, 3000);
  };

  ws.onerror = () => {
    document.getElementById("syncText").innerText = "Network error - check phone mobile data";
  };
}

function mqttPublish(topic, text) {
  if (!ws || ws.readyState !== 1 || !mqttReady) return false;
  const msgBytes = new TextEncoder().encode(text);
  const payload = [...encodeStr(topic), ...msgBytes];
  ws.send(new Uint8Array([0x30, ...encodeVarLen(payload.length), ...payload]));
  return true;
}

window.onload = connectCloud;

// ==========================================
// ROBOT UI & CONTROL LOGIC
// ==========================================
function handleRobotData(rawJson) {
  try {
    const data = JSON.parse(rawJson);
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
    document.getElementById("syncText").innerText = "Live Feed Synced: " + new Date().toLocaleTimeString();
  } catch (e) {
    console.error("JSON error:", e);
  }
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

function sendCommand(payloadObj) {
  if (!isPilot) return;
  const str = JSON.stringify(payloadObj);
  if (mqttPublish(TOPIC_CMD, str)) {
    document.getElementById("syncText").innerText = "Sent: " + str;
  } else {
    document.getElementById("syncText").innerText = "Not connected yet - check mobile data";
  }
}

function sendDrive(direction) { sendCommand({ dir: direction }); }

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
  if (firstCapture) { list.innerHTML = ""; firstCapture = false; }
  const item = document.createElement("div");
  item.className = "event-item";
  item.innerHTML = `<img src="${img.src}"><div><strong>${statusLabel}</strong></div><div class="event-time">${stamp}</div>`;
  list.prepend(item);
}
