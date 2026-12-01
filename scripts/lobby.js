// Online co-op lobby: create a password-protected room, or join one from the list.
import { roomApi } from "./multiplayer.js";

const TEMPLES = {
  forest: { name: "Forest", icon: "🌳" },
  light: { name: "Light", icon: "🔆" },
  ice: { name: "Ice", icon: "❄️" },
  crystal: { name: "Crystal", icon: "💎" },
};

let onReady = null; // (session info) => void
let modal = null;
let lastFocus = null;
let refreshSeq = 0;

export function initLobby(readyCallback) {
  onReady = readyCallback;
  modal = document.createElement("div");
  modal.id = "lobby-modal";
  modal.className = "lobby-overlay";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="lobby-dialog" role="dialog" aria-modal="true" aria-labelledby="lobby-title" aria-describedby="lobby-subtitle">
      <header class="lobby-head">
        <div>
          <h2 id="lobby-title" class="lobby-title">Online Co-op</h2>
          <p id="lobby-subtitle" class="lobby-subtitle">Bir oda kur ya da arkadaşının odasına katıl.</p>
        </div>
        <button type="button" class="lobby-icon-btn" data-close aria-label="Lobiyi kapat">&times;</button>
      </header>

      <section class="lobby-section" aria-labelledby="lobby-create-title">
        <h3 id="lobby-create-title" class="lobby-section-title">Oda oluştur</h3>
        <form id="lobby-create-form" class="lobby-form" novalidate>
          <label class="lobby-field">
            <span class="lobby-label">Oda adı</span>
            <input class="lobby-input" name="name" placeholder="ör. Akşam turu" maxlength="40" required autocomplete="off">
          </label>
          <label class="lobby-field">
            <span class="lobby-label">Adın</span>
            <input class="lobby-input" name="hostName" placeholder="Fireboy" maxlength="24" autocomplete="nickname">
          </label>
          <label class="lobby-field">
            <span class="lobby-label">Tapınak</span>
            <select class="lobby-input" name="temple">
              ${Object.entries(TEMPLES).map(([id, t]) => `<option value="${id}">${t.icon} ${t.name} Temple</option>`).join("")}
            </select>
          </label>
          <label class="lobby-field">
            <span class="lobby-label">Şifre <small>(en az 4 karakter)</small></span>
            <input class="lobby-input" name="password" type="password" minlength="4" maxlength="64" required autocomplete="new-password">
          </label>
          <button type="submit" class="lobby-btn lobby-btn-primary lobby-form-submit">Oda oluştur</button>
        </form>
      </section>

      <section class="lobby-section" aria-labelledby="lobby-rooms-title">
        <div class="lobby-rooms-head">
          <h3 id="lobby-rooms-title" class="lobby-section-title">Açık odalar <span class="lobby-count" data-count></span></h3>
          <button type="button" class="lobby-btn lobby-btn-ghost" data-refresh aria-label="Oda listesini yenile">↻ Yenile</button>
        </div>
        <div id="lobby-rooms" class="lobby-rooms" aria-live="polite" aria-busy="false"></div>
      </section>

      <p id="lobby-error" class="lobby-error" role="alert"></p>
    </div>`;
  document.body.appendChild(modal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-close]")) close();
    else if (e.target.closest("[data-refresh]")) refresh();
  });
  modal.addEventListener("submit", (e) => {
    if (e.target.id === "lobby-create-form") createRoom(e);
    else if (e.target.matches("[data-join-form]")) joinRoom(e);
    else if (e.target.matches("[data-delete-form]")) deleteRoom(e);
  });
  modal.addEventListener("keydown", onKeydown);
}

export function openLobby() {
  lastFocus = document.activeElement;
  modal.hidden = false;
  document.body.classList.add("lobby-open");
  setError("");
  refresh();
  modal.querySelector('input[name="name"]').focus();
}

function close() {
  modal.hidden = true;
  document.body.classList.remove("lobby-open");
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
}

function onKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    close();
    return;
  }
  if (e.key !== "Tab") return;
  // Keep focus inside the dialog.
  const items = [...modal.querySelectorAll("button, input, select, [tabindex]:not([tabindex='-1'])")]
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function setError(msg) {
  const el = modal.querySelector("#lobby-error");
  el.textContent = msg;
  el.classList.toggle("is-visible", Boolean(msg));
}

function setBusy(btn, busy, busyText) {
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.textContent = busyText;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
  } else {
    btn.textContent = btn.dataset.label || btn.textContent;
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
  }
}

function setCount(n) {
  modal.querySelector("[data-count]").textContent = n == null ? "" : `(${n})`;
}

async function refresh() {
  const seq = ++refreshSeq;
  const list = modal.querySelector("#lobby-rooms");
  const btn = modal.querySelector("[data-refresh]");
  list.setAttribute("aria-busy", "true");
  setBusy(btn, true, "Yükleniyor…");
  setCount(null);
  list.innerHTML = `
    <div class="lobby-state lobby-state-loading">
      <span class="lobby-spinner" aria-hidden="true"></span>
      <span>Odalar yükleniyor…</span>
    </div>`;
  try {
    const { rooms } = await roomApi.list();
    if (seq !== refreshSeq) return;
    setCount(rooms.length);
    list.innerHTML = rooms.length
      ? rooms.map(renderRow).join("")
      : `<div class="lobby-state">
           <span class="lobby-state-icon" aria-hidden="true">🏛️</span>
           <strong>Şu an açık oda yok</strong>
           <span>Yukarıdan yeni bir oda oluştur ve arkadaşına oda adını ve şifreyi gönder.</span>
         </div>`;
  } catch (err) {
    if (seq !== refreshSeq) return;
    list.innerHTML = `
      <div class="lobby-state lobby-state-error">
        <span class="lobby-state-icon" aria-hidden="true">⚠️</span>
        <strong>Odalar yüklenemedi</strong>
        <span>Bağlantını kontrol edip “Yenile”ye bas.</span>
      </div>`;
    setError(err.message);
  } finally {
    if (seq === refreshSeq) {
      list.setAttribute("aria-busy", "false");
      setBusy(btn, false);
    }
  }
}

function renderRow(r) {
  const t = TEMPLES[r.temple] || { name: String(r.temple || "?"), icon: "🏛️" };
  const templeKey = TEMPLES[r.temple] ? r.temple : "unknown";
  const full = r.status === "full";
  const players = full || r.guestName ? 2 : 1;
  const name = escapeHtml(r.name);
  const host = escapeHtml(r.hostName || "Host");
  const id = escapeHtml(r.id);
  const inputId = `lobby-pw-${id}`;
  return `
    <article class="lobby-room lobby-temple-${templeKey}${full ? " is-full" : ""}" aria-label="${name}, ${escapeHtml(t.name)} Temple">
      <div class="lobby-room-main">
        <span class="lobby-room-icon" aria-hidden="true">${t.icon}</span>
        <div class="lobby-room-info">
          <div class="lobby-room-name" title="${name}">${name}</div>
          <div class="lobby-room-meta">
            <span class="lobby-temple-tag">${escapeHtml(t.name)} Temple</span>
            <span>Kurucu: ${host}</span>
            <span class="lobby-progress">İlerleme: ${roomProgressText(r)}</span>
          </div>
        </div>
        <div class="lobby-room-status">
          <span class="lobby-badge ${full ? "lobby-badge-full" : "lobby-badge-waiting"}">${full ? "Dolu" : "Bekliyor"}</span>
          <span class="lobby-players" aria-label="${players} / 2 oyuncu">👥 ${players}/2</span>
        </div>
      </div>
      ${full ? "" : `
      <form class="lobby-join" data-join-form data-room-id="${id}" novalidate>
        <label class="lobby-sr-only" for="${inputId}">${name} odasının şifresi</label>
        <span class="lobby-lock" aria-hidden="true">🔒</span>
        <input id="${inputId}" class="lobby-input lobby-join-input" type="password" placeholder="Şifre gerekli" autocomplete="off" required>
        <button type="submit" class="lobby-btn lobby-btn-join" aria-label="${name} odasına katıl">Katıl</button>
      </form>`}
      <form class="lobby-delete" data-delete-form data-room-id="${id}" data-room-name="${name}" novalidate>
        <label class="lobby-sr-only" for="del-${inputId}">${name} odasını silmek için şifre</label>
        <input id="del-${inputId}" class="lobby-input lobby-join-input" type="password" placeholder="Silmek için şifre" autocomplete="off" required>
        <button type="submit" class="lobby-btn lobby-btn-delete" aria-label="${name} odasını sil">Sil</button>
      </form>
    </article>`;
}

async function createRoom(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('button[type="submit"]');
  if (btn.disabled) return;
  setError("");
  const f = new FormData(form);
  if (!String(f.get("name") || "").trim()) {
    setError("Oda adı gerekli.");
    form.elements.name.focus();
    return;
  }
  if (String(f.get("password") || "").length < 4) {
    setError("Şifre en az 4 karakter olmalı.");
    form.elements.password.focus();
    return;
  }
  setBusy(btn, true, "Oluşturuluyor…");
  try {
    const data = await roomApi.create(Object.fromEntries(f));
    onReady?.({ roomId: data.roomId, token: data.token, role: "host", temple: data.temple });
    close();
  } catch (err) {
    setError(err.message);
  } finally {
    setBusy(btn, false);
  }
}

async function joinRoom(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector("button");
  if (btn.disabled) return;
  const input = form.querySelector("input");
  const password = input.value;
  setError("");
  if (!password) {
    setError("Katılmak için oda şifresini gir.");
    input.focus();
    return;
  }
  setBusy(btn, true, "Katılıyor…");
  try {
    const data = await roomApi.join({ roomId: form.dataset.roomId, password, guestName: "Guest" });
    onReady?.({ roomId: data.roomId, token: data.token, role: "guest", temple: data.temple });
    close();
  } catch (err) {
    setError(err.message);
    input.select();
  } finally {
    setBusy(btn, false);
  }
}

const LEVEL_COUNTS = { forest: 32, light: 41, ice: 41, crystal: 4 };

function roomProgressText(r) {
  const total = LEVEL_COUNTS[r.temple];
  const done = (r.progress?.[r.temple] || []).length;
  return total ? `${done}/${total} bölüm` : "—";
}

async function deleteRoom(e) {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector("button");
  if (btn.disabled) return;
  const input = form.querySelector("input");
  const password = input.value;
  setError("");
  if (!password) {
    setError("Silmek için oda şifresini gir.");
    input.focus();
    return;
  }
  const name = form.dataset.roomName || "bu oda";
  if (!window.confirm(`"${name}" odası ve tüm bölüm ilerlemesi kalıcı olarak silinsin mi?`)) return;
  setBusy(btn, true, "Siliniyor…");
  try {
    await roomApi.remove({ roomId: form.dataset.roomId, password });
    await refresh();
  } catch (err) {
    setError(err.message);
    input.select();
  } finally {
    setBusy(btn, false);
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
