// ICE server list with short-lived TURN credentials (HMAC, coturn use-auth-secret).
import crypto from "node:crypto";
import { sendJson } from "../lib/http.js";

const TTL = 24 * 60 * 60;

function turnCreds(secret) {
  const expiry = Math.floor(Date.now() / 1000) + TTL;
  const username = `${expiry}:fw-turn`;
  const credential = crypto.createHmac("sha1", secret).update(username).digest("base64");
  return { username, credential };
}

export default function handler(req, res) {
  const iceServers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  const turnUrl = process.env.TURN_URL;
  const secret = process.env.TURN_SECRET;
  if (turnUrl && secret) {
    iceServers.push({ urls: turnUrl, ...turnCreds(secret) });
  }
  return sendJson(res, 200, { iceServers });
}
