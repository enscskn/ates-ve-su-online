// Room storage on Upstash Redis (provisioned via the Vercel Marketplace).
// Env: UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN).
import { Redis } from "@upstash/redis";
import crypto from "node:crypto";

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
if (!url || !token) throw new Error("Redis env vars missing (UPSTASH_REDIS_REST_URL/TOKEN)");

export const redis = new Redis({ url, token });

export const ROOM_TTL_SECONDS = 2 * 60 * 60; // rooms expire after 2h
export const MSG_TTL_SECONDS = 10 * 60;      // signaling messages expire after 10 min

export function newId(bytes = 4) {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return { salt, hash };
}

export function checkPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
