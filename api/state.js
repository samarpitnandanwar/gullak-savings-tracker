"use strict";
const { sql, ensureTables, currentUser, send, readBody, stripFutureDone } = require("./_db");

module.exports = async (req, res) => {
  try {
    await ensureTables();
    const user = await currentUser(req);
    if (!user) return send(res, 401, { error: "Please log in first." });

    if (req.method === "GET") {
      const rows = await sql(`SELECT state FROM gullak_state WHERE user_id = $1`, [user.id]);
      return send(res, 200, { state: rows.length ? rows[0].state : { active: [] } });
    }
    if (req.method === "PUT") {
      const body = await readBody(req);
      const state = stripFutureDone(body.state || { active: [] });
      if (JSON.stringify(state).length > 500000) return send(res, 413, { error: "Data too large." });
      await sql(`INSERT INTO gullak_state (user_id, state, updated_at) VALUES ($1, $2::jsonb, now())
                 ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
        [user.id, JSON.stringify(state)]);
      return send(res, 200, { ok: true, state });
    }
    return send(res, 405, { error: "Method not allowed" });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Server error. Please try again in a minute." });
  }
};
