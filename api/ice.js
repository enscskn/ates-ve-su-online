// ICE servers for WebRTC.
// Uses Cloudflare Realtime TURN when CF_TURN_KEY_ID and CF_TURN_KEY_API_TOKEN are set
// (short-lived credentials are generated per request). Falls back to public STUN otherwise.
import { sendJson } from "../lib/http.js";

const STUN = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];
const TTL_SECONDS = 4 * 60 * 60;

async function cloudflareTurn(keyId, apiToken) {
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL_SECONDS }),
    }
  );
  if (!res.ok) throw new Error(`Cloudflare TURN ${res.status}`);
  const data = await res.json();
  const servers = Array.isArray(data.iceServers) ? data.iceServers : [data.iceServers];
  return servers.filter(Boolean);
}

export default async function handler(req, res) {
  const keyId = process.env.CF_TURN_KEY_ID;
  const apiToken = process.env.CF_TURN_KEY_API_TOKEN;
  if (keyId && apiToken) {
    try {
      const turn = await cloudflareTurn(keyId, apiToken);
      return sendJson(res, 200, { iceServers: [...STUN, ...turn] });
    } catch (err) {
      console.error("[ice]", err.message);
    }
  }
  return sendJson(res, 200, { iceServers: STUN });
}
