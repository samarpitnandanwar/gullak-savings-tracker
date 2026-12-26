"use strict";
/* Daily cron (9:00 AM IST): push a reminder to every user whose deposit is due today or overdue. */
const webpush = require("web-push");
const { sql, ensureTables, send, todayIST, depositDate } = require("./_db");
const { vapidKeys } = require("./push");

const INR = n => "₹" + Math.round(n).toLocaleString("en-IN");

module.exports = async (req, res) => {
  try {
    await ensureTables();
    const { publicKey, privateKey } = await vapidKeys();
    webpush.setVapidDetails("mailto:support@gullak-savings-tracker.vercel.app", publicKey, privateKey);
    const today = todayIST();
    const subs = await sql(
      `SELECT p.endpoint, p.subscription, p.user_id, s.state
       FROM gullak_push_subs p LEFT JOIN gullak_state s ON s.user_id = p.user_id`);
    let sent = 0, skipped = 0;
    const byUser = {};
    for (const row of subs) (byUser[row.user_id] = byUser[row.user_id] || []).push(row);

    for (const [userId, rows] of Object.entries(byUser)) {
      const state = rows[0].state || { active: [] };
      let dueToday = [], overdue = 0;
      for (const t of state.active || []) {
        (t.amounts || []).forEach((amt, i) => {
          if (t.done && i in t.done) return;
          const d = depositDate(t.startDate, t.period, i);
          if (d === today) dueToday.push({ amt, name: t.name });
          else if (d < today) overdue++;
        });
      }
      if (!dueToday.length && !overdue) { skipped++; continue; }
      const log = await sql(
        `INSERT INTO gullak_reminder_log (user_id, sent_on) VALUES ($1, $2::date)
         ON CONFLICT DO NOTHING RETURNING user_id`, [userId, today]);
      if (!log.length) { skipped++; continue; } // already reminded today
      const total = dueToday.reduce((s, x) => s + x.amt, 0);
      const body = dueToday.length
        ? `Aaj ${INR(total)} save karna hai (${dueToday.map(x => x.name).join(", ")}). Gullak kholo aur tick karo! 🐷`
        : `${overdue} deposit${overdue > 1 ? "s" : ""} overdue hai. Aaj complete karke streak bachao! 🐷`;
      const payload = JSON.stringify({ title: "Gullak reminder 🐷", body, url: "/#tracker" });
      for (const row of rows) {
        try { await webpush.sendNotification(row.subscription, payload); sent++; }
        catch (e) {
          if (e.statusCode === 404 || e.statusCode === 410)
            await sql(`DELETE FROM gullak_push_subs WHERE endpoint = $1`, [row.endpoint]);
        }
      }
    }
    return send(res, 200, { ok: true, date: today, sent, skipped });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: "Reminder job failed." });
  }
};
