"use strict";
const webpush = require("web-push");
const { sql, ensureTables, currentUser, send, readBody } = require("./_db");

async function vapidKeys() {
  const rows = await sql(`SELECT key, value FROM gullak_config WHERE key IN ('vapid_public','vapid_private')`);
  const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
  if (map.vapid_public && map.vapid_private) return { publicKey: map.vapid_public, privateKey: map.vapid_private };
  const keys = webpush.generateVAPIDKeys();
  await sql(`INSERT INTO gullak_config (key, value) VALUES ('vapid_public', $1), ('vapid_private', $2)
             ON CONFLICT (key) DO NOTHING`, [keys.publicKey, keys.privateKey]);
  const again = await sql(`SELECT key, value FROM gullak_config WHERE key IN ('vapid_public','vapid_private')`);
  const m2 = Object.fromEntries(again.map(r => [r.key, r.value]));
  return { publicKey: m2.vapid_public, privateKey: m2.vapid_private };
}

module.exports = async (req, res) => {
  try {
    await ensureTables();
    if (req.method === "GET") {
      const { publicKey } = await vapidKeys();
      return send(res, 200, { publicKey });
    }
    const user = await currentUser(req);
    if (!user) return send(res, 401, { error: "Please log in first." });
    const body = await readBody(req);
    if (req.method === "POST" && body.subscription && body.subscription.endpoint) {
      await sql(`INSERT INTO gullak_push_subs (endpoint, user_id, subscription)
                 VALUES ($1, $2, $3::jsonb)
                 ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, subscription = EXCLUDED.subscription`,
        [body.subscription.endpoint, user.id, JSON.stringify(body.subscription)]);
      return send(res, 200, { ok: true });
    }
    if (req.method === "DELETE" && body.endpoint) {
      await sql(`DELETE FROM gullak_push_subs WHERE endpoint = $1 AND user_id = $2`, [body.endpoint, user.id]);
      return send(res, 200, { ok: true });
    }
    return send(res, 400, { error: "Bad request." });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Server error." });
  }
};
module.exports.vapidKeys = vapidKeys;
