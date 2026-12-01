// Online co-op over WebRTC. Room state and signaling go through /api (Vercel functions + Redis).
// Host streams the Ruffle canvas as a video track; guest sends WASD over a DataChannel.

const API = "/api";
const POLL_MS = 400;

async function call(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const roomApi = {
  list: () => call("/rooms"),
  create: (body) => call("/rooms", { method: "POST", body: JSON.stringify({ action: "create", ...body }) }),
  join: (body) => call("/rooms", { method: "POST", body: JSON.stringify({ action: "join", ...body }) }),
  remove: (body) => call("/rooms", { method: "POST", body: JSON.stringify({ action: "delete", ...body }) }),
  setLevel: (body) => call("/rooms", { method: "POST", body: JSON.stringify({ action: "progress", ...body }) }),
};

// Finds the Ruffle canvas, including inside <ruffle-player> shadow roots.
export function findRuffleCanvas() {
  const host = document.querySelector("#game-canvas");
  if (!host) return null;
  const search = (root) => {
    const direct = root.querySelector?.("canvas");
    if (direct) return direct;
    for (const el of root.querySelectorAll?.("*") || []) {
      if (el.shadowRoot) {
        const found = search(el.shadowRoot);
        if (found) return found;
      }
    }
    return null;
  };
  return search(host);
}

function waitFor(fn, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const v = fn();
      if (v) return resolve(v);
      if (Date.now() - started > timeoutMs) return reject(new Error("Oyun canvas'ı bulunamadı"));
      setTimeout(tick, 250);
    };
    tick();
  });
}

export class OnlineSession {
  constructor({ roomId, token, role }) {
    this.roomId = roomId;
    this.token = token;
    this.role = role; // "host" | "guest"
    this.pc = null;
    this.keyChannel = null;
    this.pollTimer = null;
    this.iceServers = null;
    this.pendingIce = [];
    this.stopProxy = null;
    this.closed = false;
    this.handlers = { onKey: null, onStream: null, onConnected: null, onClosed: null };
  }

  async start() {
    const { iceServers } = await call("/ice");
    this.iceServers = iceServers;
    this.pollTimer = setInterval(() => {
      this.poll().catch((e) => console.warn("[mp] poll:", e.message));
    }, POLL_MS);
    if (this.role === "guest") await this.signal("ready");
  }

  signal(type, payload = null) {
    return call("/signal", {
      method: "POST",
      body: JSON.stringify({ roomId: this.roomId, token: this.token, type, payload }),
    });
  }

  async poll() {
    if (this.closed) return;
    const { messages } = await call(
      `/signal?roomId=${encodeURIComponent(this.roomId)}&token=${encodeURIComponent(this.token)}`
    );
    for (const m of messages) await this.handle(m);
  }

  async handle(m) {
    switch (m.type) {
      case "ready":
        if (this.role === "host" && !this.pc) await this.startStreaming();
        break;
      case "offer":
        if (this.role === "guest" && !this.pc) await this.acceptOffer(m.payload);
        break;
      case "answer":
        if (this.role === "host" && this.pc) {
          await this.pc.setRemoteDescription(m.payload);
          await this.flushIce();
        }
        break;
      case "ice":
        if (!this.pc || !this.pc.remoteDescription) this.pendingIce.push(m.payload);
        else await this.pc.addIceCandidate(m.payload).catch(() => {});
        break;
      case "closed":
        this.close();
        break;
    }
  }

  async flushIce() {
    const queued = this.pendingIce.splice(0);
    for (const c of queued) await this.pc.addIceCandidate(c).catch(() => {});
  }

  makePc() {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    pc.onicecandidate = (e) => {
      if (e.candidate) this.signal("ice", e.candidate.toJSON()).catch(() => {});
    };
    pc.ontrack = (e) => this.handlers.onStream?.(e.streams[0] || new MediaStream([e.track]));
    pc.ondatachannel = (e) => this.bindKeyChannel(e.channel);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") this.handlers.onConnected?.();
      if (pc.connectionState === "failed" || pc.connectionState === "closed") this.close();
    };
    return pc;
  }

  bindKeyChannel(ch) {
    this.keyChannel = ch;
    ch.onmessage = (e) => {
      const { code, pressed } = JSON.parse(e.data);
      this.handlers.onKey?.(code, pressed);
    };
  }

  sendKey(code, pressed) {
    if (this.keyChannel?.readyState === "open") {
      this.keyChannel.send(JSON.stringify({ code, pressed }));
    }
  }

  async startStreaming() {
    const source = await waitFor(findRuffleCanvas);
    this.pc = this.makePc();
    this.bindKeyChannel(this.pc.createDataChannel("keys", { ordered: true }));
    const stream = this.captureProxy(source);
    stream.getTracks().forEach((t) => this.pc.addTrack(t, stream));
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.signal("offer", this.pc.localDescription.toJSON());
  }

  async acceptOffer(desc) {
    this.pc = this.makePc();
    await this.pc.setRemoteDescription(desc);
    await this.flushIce();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.signal("answer", this.pc.localDescription.toJSON());
  }

  // Copies each Ruffle frame to a 2D canvas so captureStream works reliably.
  captureProxy(source) {
    // Prefer capturing the canvas directly: WebGL canvases return blank pixels to drawImage,
    // but captureStream reads the composited frames. Fall back to the 2D proxy otherwise.
    if (typeof source.captureStream === "function") {
      return source.captureStream(30);
    }
    const proxy = document.createElement("canvas");
    proxy.width = source.width || 800;
    proxy.height = source.height || 600;
    const ctx = proxy.getContext("2d", { alpha: false });
    let running = true;
    let raf = 0;
    const tick = () => {
      if (!running) return;
      if (source.width && (source.width !== proxy.width || source.height !== proxy.height)) {
        proxy.width = source.width;
        proxy.height = source.height;
      }
      try { ctx.drawImage(source, 0, 0); } catch (_) {}
      raf = requestAnimationFrame(tick);
    };
    tick();
    this.stopProxy = () => { running = false; cancelAnimationFrame(raf); };
    return proxy.captureStream(30);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pollTimer);
    this.stopProxy?.();
    this.keyChannel?.close();
    this.pc?.close();
    this.pc = null;
    this.keyChannel = null;
    this.handlers.onClosed?.();
  }

  async leave() {
    await this.signal("closed").catch(() => {});
    this.close();
  }
}
