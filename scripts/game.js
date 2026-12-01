// Entry point — temple selection, Ruffle SWF player, and online co-op.
// Host runs the game (Arrow keys = Fireboy) and streams it. Guest watches and sends W/A/D (Watergirl).

import { initLanding, setGameStartCallback, backToMenu, TEMPLES } from "./landing.js";
import { initLobby, openLobby } from "./lobby.js";
import { OnlineSession } from "./multiplayer.js";
import { initProgress, openProgress } from "./progress.js";

let rufflePlayer = null;
let session = null;

let progressBtn = null;

function addProgressButton(info) {
  removeProgressButton();
  progressBtn = document.createElement("button");
  progressBtn.type = "button";
  progressBtn.className = "btn-header";
  progressBtn.textContent = "Bölümler";
  progressBtn.setAttribute("aria-haspopup", "dialog");
  progressBtn.addEventListener("click", () => openProgress(info));
  document.getElementById("game-title").parentElement.appendChild(progressBtn);
}

function removeProgressButton() {
  progressBtn?.remove();
  progressBtn = null;
}

function destroyGame() {
  session?.close();
  session = null;
  removeProgressButton();
  if (rufflePlayer) { rufflePlayer.remove(); rufflePlayer = null; }
  document.getElementById("game-canvas").innerHTML = "";
}

function showGameScreen(title) {
  document.getElementById("screen-select").style.display = "none";
  document.getElementById("screen-game").style.display = "flex";
  document.getElementById("game-title").textContent = title;
}

function loadGameSWF(temple) {
  const container = document.getElementById("game-canvas");
  container.innerHTML = "";
  container.style.position = "relative";

  const ruffle = window.RufflePlayer.newest();
  rufflePlayer = ruffle.createPlayer();
  rufflePlayer.style.width = "100%";
  rufflePlayer.style.height = "100%";
  container.appendChild(rufflePlayer);
  rufflePlayer.load({ url: `../assets/temple/${temple}/game.swf`, base: `../assets/temple/${temple}/` });
}

// Solo play: local keyboard only.
function startSolo(temple) {
  destroyGame();
  showGameScreen(`${TEMPLES[temple].name} — Arrow Keys: Fireboy | WASD: Watergirl`);
  loadGameSWF(temple);
}

// Online play: room info comes from the lobby.
function startOnline({ roomId, token, role, temple }) {
  destroyGame();
  const label = role === "host" ? "HOST — Arrow Keys = Fireboy" : "GUEST — WASD = Watergirl";
  showGameScreen(`${label} · ${TEMPLES[temple].name}`);

  session = new OnlineSession({ roomId, token, role });
  addProgressButton({ roomId, token, temple });
  session.handlers.onClosed = () => {
    const status = document.getElementById("guest-status");
    if (status) {
      status.textContent = "Bağlantı kurulamadı. Farklı ağlarda TURN sunucusu gerekir.";
      status.style.color = "#ff6b6b";
    }
    console.warn("[online] bağlantı kapandı veya kurulamadı");
  };

  if (role === "host") {
    loadGameSWF(temple);
    session.handlers.onKey = injectGuestKey;
    session.start().catch((e) => console.error("[host]", e));
  } else {
    showGuestView();
    session.handlers.onStream = attachRemoteStream;
    session.start().catch((e) => console.error("[guest]", e));
    bindGuestKeys();
  }
}

function showGuestView() {
  const container = document.getElementById("game-canvas");
  container.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;background:#000;color:#fff;font-family:sans-serif">
      <p id="guest-status" style="font-size:18px;color:#4ecca3;margin-bottom:12px">Host'a bağlanılıyor...</p>
      <video id="remote-video" autoplay playsinline muted style="width:800px;max-width:96%;background:#111;border-radius:4px"></video>
      <p style="font-size:12px;color:#888;margin-top:12px">W A D tuşlarıyla Watergirl'ü kontrol et</p>
    </div>`;
}

function attachRemoteStream(stream) {
  const video = document.getElementById("remote-video");
  if (!video) return;
  video.srcObject = stream;
  video.play().catch(() => {
    document.body.addEventListener("click", () => video.play(), { once: true });
  });
  const status = document.getElementById("guest-status");
  if (status) status.textContent = "Yayın bağlı";
}

// Guest: forward W/A/D to the host over the DataChannel.
const GUEST_KEYS = new Set(["KeyA", "KeyD", "KeyW"]);
const guestDown = {};
function onGuestKey(e) {
  if (!GUEST_KEYS.has(e.code)) return;
  const pressed = e.type === "keydown";
  if (guestDown[e.code] === pressed) return;
  guestDown[e.code] = pressed;
  session?.sendKey(e.code, pressed);
}
function bindGuestKeys() {
  window.addEventListener("keydown", onGuestKey);
  window.addEventListener("keyup", onGuestKey);
}

// Host: apply the guest's key state to the Ruffle player.
// NOTE: the official Ruffle build has no simulate_key_down API; this dispatches DOM key events
// and must be verified in a browser before relying on it.
function injectGuestKey(code, pressed) {
  if (!rufflePlayer) return;
  const type = pressed ? "keydown" : "keyup";
  const key = code.replace("Key", "").toLowerCase();
  rufflePlayer.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true }));
}

document.addEventListener("DOMContentLoaded", () => {
  initLanding();
  setGameStartCallback(startSolo);
  initLobby((info) => startOnline(info));
  initProgress();
  document.getElementById("btn-lobby").addEventListener("click", openLobby);
  document.addEventListener("game:stop", () => destroyGame());
  document.getElementById("btn-back-menu").addEventListener("click", () => {
    session?.leave();
    backToMenu();
  });
});

export { backToMenu };
