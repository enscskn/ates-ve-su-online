// Small helpers shared by the API routes.
export function sendJson(res, status, body) {
  res.status(status).json(body);
}

export function clean(str, max) {
  return String(str ?? "").trim().slice(0, max);
}
