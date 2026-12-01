// Online co-op lobby: create a password-protected room, or join one from the list.
import { roomApi } from "./multiplayer.js";

const TEMPLE_NAMES = { forest: "Forest", light: "Light", ice: "Ice", crystal: "Crystal" };

let onReady = null; // (session info) => void
let modal = null;

export function initLobby(readyCallback) {
  onReady = readyCallback;
  modal = document.createElement("div");
  modal.id = "lobby-modal";
  modal.style.cssText = "display:none;position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.7);align-items:center;justify-content:center;font-family:sans-serif;color:#eee";
  modal.innerHTML = `
    <div style="background:#1a1a2e;border-radius:10px;padding:20px;width:min(560px,92vw);max-height:86vh;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.6)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <h3 style="margin:0;color:#ff6b35">Online Co-op</h3>
        <button data-close style="background:none;border:none;color:#888;font-size:20px;cursor:pointer">&times;</button>
      </div>
      <details open style="margin-bottom:14px">
        <summary style="cursor:pointer;color:#4ecca3;font-weight:600">Oda oluştur</summary>
        <form id="lobby-create-form" style="display:grid;gap:8px;margin-top:10px">
          <input name="name" placeholder="Oda adı" maxlength="40" required style="${inputStyle()}">
          <input name="hostName" placeholder="Adın" maxlength="24" style="${inputStyle()}">
          <select name="temple" style="${inputStyle()}">
            <option value="forest">Forest Temple</option>
            <option value="light">Light Temple</option>
            <option value="ice">Ice Temple</option>
            <option value="crystal">Crystal Temple</option>
          </select>
          <input name="password" type="password" placeholder="Şifre (en az 4 karakter)" minlength="4" maxlength="64" required style="${inputStyle()}">
          <button type="submit" style="${buttonStyle('#4ecca3', '#1a1a2e')}">Oda oluştur</button>
        </form>
      </details>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong>Açık odalar</strong>
        <button data-refresh style="${buttonStyle('#333', '#eee', true)}">Yenile</button>
      </div>
      <div id="lobby-rooms" style="display:grid;gap:8px"></div>
      <p id="lobby-error" style="color:#ff6b6b;font-size:13px;min-height:18px;margin:10px 0 0"></p>
    </div>`;
  document.body.appendChild(modal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
    if (e.target.closest("[data-refresh]")) refresh();
    const join = e.target.closest("[data-join]");
    if (join) joinRoom(join.dataset.join, join.closest(".room-row"));
  });
  modal.querySelector("#lobby-create-form").addEventListener("submit", createRoom);
}

export function openLobby() {
  modal.style.display = "flex";
  setError("");
  refresh();
}

function close() {
  modal.style.display = "none";
}

function setError(msg) {
  modal.querySelector("#lobby-error").textContent = msg;
}

async function refresh() {
  const list = modal.querySelector("#lobby-rooms");
  list.innerHTML = `<p style="color:#888;margin:4px 0">Yükleniyor...</p>`;
  try {
    const { rooms } = await roomApi.list();
    if (!rooms.length) {
      list.innerHTML = `<p style="color:#888;margin:4px 0">Açık oda yok. Yeni bir oda oluştur.</p>`;
      return;
    }
    list.innerHTML = rooms.map(renderRow).join("");
  } catch (err) {
    list.innerHTML = "";
    setError(err.message);
  }
}

function renderRow(r) {
  const temple = TEMPLE_NAMES[r.temple] || r.temple;
  const full = r.status === "full";
  return `
    <div class="room-row" style="display:flex;gap:8px;align-items:center;background:#16213e;border-radius:6px;padding:10px">
      <div style="flex:1;min-width:0">
        <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.name)}</div>
        <div style="color:#888;font-size:12px">${temple} Temple · ${escapeHtml(r.hostName)} ${full ? "· dolu" : "· bekliyor"}</div>
      </div>
      ${full ? "" : `
        <input type="password" placeholder="Şifre" style="${inputStyle()};width:110px;margin:0">
        <button data-join="${r.id}" style="${buttonStyle('#3498db', '#fff')}">Katıl</button>`}
    </div>`;
}

async function createRoom(e) {
  e.preventDefault();
  const f = new FormData(e.target);
  setError("");
  try {
    const data = await roomApi.create(Object.fromEntries(f));
    onReady?.({ roomId: data.roomId, token: data.token, role: "host", temple: data.temple });
    close();
  } catch (err) {
    setError(err.message);
  }
}

async function joinRoom(roomId, row) {
  const password = row.querySelector("input[type=password]").value;
  setError("");
  try {
    const data = await roomApi.join({ roomId, password, guestName: "Guest" });
    onReady?.({ roomId: data.roomId, token: data.token, role: "guest", temple: data.temple });
    close();
  } catch (err) {
    setError(err.message);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function inputStyle() {
  return "padding:8px;border-radius:4px;border:1px solid #333;background:#0f3460;color:#fff;font-size:14px;margin:0";
}

function buttonStyle(bg, fg, small = false) {
  return `padding:${small ? "4px 10px" : "8px 12px"};border:none;border-radius:4px;background:${bg};color:${fg};font-weight:600;cursor:pointer`;
}
