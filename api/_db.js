"use strict";
/* Neon PostgreSQL over HTTP — no driver needed, works in Vercel functions. */
const crypto = require("crypto");

async function sql(query, params = []) {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL is not configured");
  const host = new URL(url).host;
  const res = await fetch(`https://${host}/sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Neon-Connection-String": url },
    body: JSON.stringify({ query, params }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("Database error: " + (data.message || res.status));
  return data.rows || [];
}

let ready = null;
function ensureTables() {
  if (!ready) {
    ready = (async () => {
      await sql(`CREATE TABLE IF NOT EXISTS gullak_users (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
      await sql(`CREATE TABLE IF NOT EXISTS gullak_sessions (
        token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES gullak_users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
      await sql(`CREATE TABLE IF NOT EXISTS gullak_state (
        user_id INTEGER PRIMARY KEY REFERENCES gullak_users(id) ON DELETE CASCADE,
        state JSONB NOT NULL DEFAULT '{"active":[]}'::jsonb, updated_at TIMESTAMPTZ DEFAULT now())`);
      await sql(`CREATE TABLE IF NOT EXISTS gullak_push_subs (
        endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES gullak_users(id) ON DELETE CASCADE,
        subscription JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
      await sql(`CREATE TABLE IF NOT EXISTS gullak_config (
        key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
      await sql(`CREATE TABLE IF NOT EXISTS gullak_reminder_log (
        user_id INTEGER NOT NULL, sent_on DATE NOT NULL, PRIMARY KEY (user_id, sent_on))`);
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(password, salt, 64);
  const orig = Buffer.from(hash, "hex");
  return calc.length === orig.length && crypto.timingSafeEqual(calc, orig);
}
const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach(part => {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
async function currentUser(req) {
  const token = parseCookies(req).gullak_session;
  if (!token) return null;
  const rows = await sql(
    `SELECT u.id, u.name, u.email FROM gullak_sessions s
     JOIN gullak_users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`, [sha256(token)]);
  return rows[0] || null;
}
async function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  await sql(`INSERT INTO gullak_sessions (token_hash, user_id, expires_at)
             VALUES ($1, $2, now() + interval '90 days')`, [sha256(token), userId]);
  res.setHeader("Set-Cookie",
    `gullak_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${90 * 24 * 3600}`);
}
function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", "gullak_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
}
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}
/* Today's date in India (YYYY-MM-DD) — deposits unlock on their calendar date. */
function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
function depositDate(startDate, period, i) {
  const d = new Date(startDate + "T00:00:00Z");
  if (period === "day") d.setUTCDate(d.getUTCDate() + i);
  else if (period === "week") d.setUTCDate(d.getUTCDate() + 7 * i);
  else if (period === "biweek") d.setUTCDate(d.getUTCDate() + 14 * i);
  else if (period === "month") {
    const day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + i);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}
/* Server-side lock: a deposit can never be marked done before its date. */
function stripFutureDone(state) {
  const today = todayIST();
  if (!state || !Array.isArray(state.active)) return { active: [] };
  state.active = state.active.slice(0, 50).map(t => {
    if (!t || !Array.isArray(t.amounts) || !t.startDate || !t.done) return t;
    for (const k of Object.keys(t.done)) {
      if (depositDate(t.startDate, t.period, Number(k)) > today) delete t.done[k];
    }
    return t;
  });
  return state;
}

module.exports = { sql, ensureTables, hashPassword, verifyPassword, sha256, parseCookies,
  currentUser, createSession, clearSessionCookie, send, readBody, todayIST, depositDate, stripFutureDone };
