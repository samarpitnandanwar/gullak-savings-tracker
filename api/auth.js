"use strict";
const { sql, ensureTables, hashPassword, verifyPassword, sha256, parseCookies,
  currentUser, createSession, clearSessionCookie, send, readBody } = require("./_db");

module.exports = async (req, res) => {
  try {
    await ensureTables();
    if (req.method === "GET") {
      const user = await currentUser(req);
      return send(res, 200, { user: user ? { id: user.id, name: user.name, email: user.email } : null });
    }
    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    const body = await readBody(req);
    const action = body.action;

    if (action === "delete") {
      const user = await currentUser(req);
      if (!user) return send(res, 401, { error: "Please log in first." });
      const rows = await sql(`SELECT password_hash FROM gullak_users WHERE id = $1`, [user.id]);
      if (!rows.length || !verifyPassword(String(body.password || ""), rows[0].password_hash))
        return send(res, 401, { error: "Wrong password." });
      await sql(`DELETE FROM gullak_users WHERE id = $1`, [user.id]);
      clearSessionCookie(res);
      return send(res, 200, { ok: true });
    }
    if (action === "logout") {
      const token = parseCookies(req).gullak_session;
      if (token) await sql(`DELETE FROM gullak_sessions WHERE token_hash = $1`, [sha256(token)]);
      clearSessionCookie(res);
      return send(res, 200, { ok: true });
    }

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Enter a valid email address." });
    if (password.length < 8) return send(res, 400, { error: "Password must be at least 8 characters." });

    if (action === "signup") {
      const name = String(body.name || "").trim().slice(0, 60) || email.split("@")[0];
      const existing = await sql(`SELECT id FROM gullak_users WHERE email = $1`, [email]);
      if (existing.length) return send(res, 409, { error: "Account already exists. Please log in." });
      const rows = await sql(
        `INSERT INTO gullak_users (name, email, password_hash) VALUES ($1, $2, $3)
         RETURNING id, name, email`, [name, email, hashPassword(password)]);
      await sql(`INSERT INTO gullak_state (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [rows[0].id]);
      await createSession(res, rows[0].id);
      return send(res, 201, { user: rows[0] });
    }

    if (action === "login") {
      const rows = await sql(`SELECT id, name, email, password_hash FROM gullak_users WHERE email = $1`, [email]);
      if (!rows.length || !verifyPassword(password, rows[0].password_hash))
        return send(res, 401, { error: "Wrong email or password." });
      await createSession(res, rows[0].id);
      const { password_hash, ...user } = rows[0];
      return send(res, 200, { user });
    }

    return send(res, 400, { error: "Unknown action." });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Server error. Please try again in a minute." });
  }
};
