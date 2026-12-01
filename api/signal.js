// WebRTC signaling via Redis queues.
// POST /api/signal {roomId, token, type, payload}  -> pushes to the other seat's queue
// GET  /api/signal?roomId=..&token=..              -> drains messages addressed to this seat
import { redis, MSG_TTL_SECONDS } from "../lib/store.js";
import { sendJson, clean } from "../lib/http.js";

const MAX_BATCH = 50;

async function seatFor(roomId, token) {
  const room = await redis.get(`room:${roomId}`);
  if (!room || !token) return null;
  if (token === room.hostToken) return "host";
  if (token === room.guestToken) return "guest";
  return null;
}

export default async function handler(req, res) {
  try {
    const roomId = clean(req.method === "GET" ? req.query.roomId : req.body?.roomId, 16);
    const token = clean(req.method === "GET" ? req.query.token : req.body?.token, 128);
    const seat = await seatFor(roomId, token);
    if (!seat) return sendJson(res, 403, { error: "Yetkisiz" });

    const inbox = (s) => `sig:${roomId}:${s}`;

    if (req.method === "POST") {
      const other = seat === "host" ? "guest" : "host";
      const msg = { type: clean(req.body?.type, 32), payload: req.body?.payload ?? null };
      await redis.rpush(inbox(other), JSON.stringify(msg));
      await redis.expire(inbox(other), MSG_TTL_SECONDS);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "GET") {
      const messages = [];
      for (let i = 0; i < MAX_BATCH; i++) {
        const raw = await redis.lpop(inbox(seat));
        if (raw == null) break;
        messages.push(typeof raw === "string" ? JSON.parse(raw) : raw);
      }
      return sendJson(res, 200, { messages });
    }

    return sendJson(res, 405, { error: "Method not allowed" });
  } catch (err) {
    console.error("[signal]", err);
    return sendJson(res, 500, { error: "Sunucu hatası" });
  }
}
