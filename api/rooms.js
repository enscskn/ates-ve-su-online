// GET  /api/rooms                         -> list open rooms (no secrets)
// POST /api/rooms {action:"create", name, password, hostName}  -> {roomId, token}
// POST /api/rooms {action:"join", roomId, password, guestName} -> {roomId, token}
import crypto from "node:crypto";
import { redis, newId, hashPassword, checkPassword, ROOM_TTL_SECONDS } from "../lib/store.js";
import { sendJson, clean } from "../lib/http.js";

const INDEX = "rooms:index";
const TEMPLES = ["forest", "light", "ice", "crystal"];
const MAX_ROOMS_LISTED = 100;

function publicRoom(r) {
  return {
    id: r.id,
    name: r.name,
    temple: r.temple,
    hostName: r.hostName,
    guestName: r.guestName || null,
    locked: true,
    status: r.guestName ? "full" : "waiting",
    createdAt: r.createdAt,
  };
}

async function listRooms() {
  const ids = await redis.zrange(INDEX, 0, MAX_ROOMS_LISTED - 1, { rev: true });
  if (!ids.length) return [];
  const rooms = await redis.mget(...ids.map((id) => `room:${id}`));
  const live = [];
  const stale = [];
  ids.forEach((id, i) => {
    if (rooms[i]) live.push(publicRoom(rooms[i]));
    else stale.push(id);
  });
  if (stale.length) await redis.zrem(INDEX, ...stale);
  return live;
}

async function createRoom({ name, password, hostName, temple }) {
  const roomName = clean(name, 40);
  if (!TEMPLES.includes(temple)) return { error: "Geçersiz tapınak" };
  const host = clean(hostName, 24) || "Host";
  if (!roomName) return { error: "Oda adı gerekli" };
  if (!password || password.length < 4 || password.length > 64) {
    return { error: "Şifre 4-64 karakter olmalı" };
  }
  const id = newId(3);
  const { salt, hash } = hashPassword(password);
  const token = crypto.randomBytes(24).toString("hex");
  const room = {
    id,
    name: roomName,
    temple,
    hostName: host,
    guestName: null,
    salt,
    passHash: hash,
    hostToken: token,
    guestToken: null,
    createdAt: Date.now(),
  };
  await redis.set(`room:${id}`, room, { ex: ROOM_TTL_SECONDS });
  await redis.zadd(INDEX, { score: room.createdAt, member: id });
  return { roomId: id, token, temple };
}

async function joinRoom({ roomId, password, guestName }) {
  const room = await redis.get(`room:${clean(roomId, 16)}`);
  if (!room) return { error: "Oda bulunamadı" };
  if (room.guestName) return { error: "Oda dolu" };
  if (!checkPassword(String(password ?? ""), room.salt, room.passHash)) {
    return { error: "Şifre yanlış" };
  }
  const token = crypto.randomBytes(24).toString("hex");
  room.guestName = clean(guestName, 24) || "Guest";
  room.guestToken = token;
  // Keep the remaining TTL by writing with the original expiry window.
  await redis.set(`room:${room.id}`, room, { ex: ROOM_TTL_SECONDS });
  return { roomId: room.id, token, temple: room.temple };
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      return sendJson(res, 200, { rooms: await listRooms() });
    }
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });

    const body = req.body || {};
    if (body.action === "create") {
      const out = await createRoom(body);
      return sendJson(res, out.error ? 400 : 201, out);
    }
    if (body.action === "join") {
      const out = await joinRoom(body);
      return sendJson(res, out.error ? 400 : 200, out);
    }
    return sendJson(res, 400, { error: "Bilinmeyen işlem" });
  } catch (err) {
    console.error("[rooms]", err);
    return sendJson(res, 500, { error: "Sunucu hatası" });
  }
}
