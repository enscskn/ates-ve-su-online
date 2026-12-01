// ICE servers for WebRTC.
// With METERED_APP and METERED_API_KEY set, fetches TURN credentials from Metered on the server
// (the API key never reaches the browser). Falls back to public STUN otherwise.
import { sendJson } from "../lib/http.js";

const STUN = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

async function meteredTurn(app, apiKey) {
  const url = `https://${encodeURIComponent(app)}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Metered TURN ${res.status}`);
  const servers = await res.json();
  return Array.isArray(servers) ? servers : [];
}

export default async function handler(req, res) {
  const app = process.env.METERED_APP;
  const apiKey = process.env.METERED_API_KEY;
  if (app && apiKey) {
    try {
      const turn = await meteredTurn(app, apiKey);
      return sendJson(res, 200, { iceServers: [...STUN, ...turn] });
    } catch (err) {
      console.error("[ice]", err.message);
    }
  }
  return sendJson(res, 200, { iceServers: STUN });
}
