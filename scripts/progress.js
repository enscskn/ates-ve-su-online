// Per-room level progress. Progress is stored on the room and stays until the room is deleted.
// Levels are marked manually by either player (the game does not expose level completion to the page).
import { roomApi } from "./multiplayer.js";

const LEVEL_COUNTS = { forest: 32, light: 41, ice: 41, crystal: 4 };
const TEMPLE_NAMES = { forest: "Forest", light: "Light", ice: "Ice", crystal: "Crystal" };

let modal = null;
let ctx = null; // { roomId, token, temple }
let timer = null;

export function initProgress() {
  modal = document.createElement("div");
  modal.id = "progress-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Bölüm ilerlemesi");
  modal.style.cssText = "display:none;position:fixed;inset:0;z-index:9100;background:rgba(0,0,0,.7);align-items:center;justify-content:center;font-family:sans-serif;color:#eee";
  modal.innerHTML = `
    <div style="background:#1a1a2e;border-radius:10px;padding:20px;width:min(640px,94vw);max-height:86vh;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.6)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h3 id="progress-title" style="margin:0;color:#ff6b35">Bölüm ilerlemesi</h3>
        <button data-close aria-label="Kapat" style="background:none;border:none;color:#888;font-size:22px;cursor:pointer">&times;</button>
      </div>
      <p style="color:#999;font-size:13px;margin:0 0 12px">Bir bölümü bitirdiğinizde işaretleyin. Kayıtlar oda silinene kadar saklanır.</p>
      <div id="progress-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px"></div>
      <p id="progress-error" role="alert" style="color:#ff6b6b;font-size:13px;min-height:18px;margin:10px 0 0"></p>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
    const cell = e.target.closest("[data-level]");
    if (cell) toggle(Number(cell.dataset.level));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.style.display !== "none") close();
  });
}

export function openProgress(session) {
  ctx = session;
  modal.style.display = "flex";
  modal.querySelector("#progress-title").textContent = `Bölüm ilerlemesi · ${TEMPLE_NAMES[session.temple]} Temple`;
  refresh();
  timer = setInterval(refresh, 4000);
}

function close() {
  modal.style.display = "none";
  clearInterval(timer);
}

async function currentDone() {
  const { rooms } = await roomApi.list();
  const room = rooms.find((r) => r.id === ctx.roomId);
  return new Set(room?.progress?.[ctx.temple] || []);
}

async function refresh() {
  if (!ctx) return;
  try {
    const done = await currentDone();
    render(done);
    modal.querySelector("#progress-error").textContent = "";
  } catch (err) {
    modal.querySelector("#progress-error").textContent = err.message;
  }
}

function render(done) {
  const total = LEVEL_COUNTS[ctx.temple];
  const cells = [];
  for (let n = 1; n <= total; n++) {
    const on = done.has(n);
    cells.push(`
      <button data-level="${n}" aria-pressed="${on}" aria-label="Bölüm ${n}${on ? ", tamamlandı" : ""}"
        style="padding:10px 0;border-radius:6px;border:1px solid ${on ? "#4ecca3" : "#333"};background:${on ? "#1f4d3e" : "#16213e"};color:${on ? "#c9f7e6" : "#ccc"};font-weight:600;cursor:pointer">
        ${on ? "✓ " : ""}${n}
      </button>`);
  }
  modal.querySelector("#progress-grid").innerHTML = cells.join("");
  const summary = `${done.size}/${total} bölüm tamamlandı`;
  modal.querySelector("#progress-title").textContent = `Bölüm ilerlemesi · ${TEMPLE_NAMES[ctx.temple]} Temple — ${summary}`;
}

async function toggle(level) {
  const cell = modal.querySelector(`[data-level="${level}"]`);
  const done = cell?.getAttribute("aria-pressed") === "true";
  if (cell) cell.disabled = true;
  try {
    await roomApi.setLevel({ roomId: ctx.roomId, token: ctx.token, temple: ctx.temple, level, done: !done });
    await refresh();
  } catch (err) {
    modal.querySelector("#progress-error").textContent = err.message;
  } finally {
    if (cell) cell.disabled = false;
  }
}
