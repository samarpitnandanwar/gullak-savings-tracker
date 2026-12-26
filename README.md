# Gullak — Savings Tracker

₹50 se shuru, 1 saal mein ₹68,900.

A free, mobile-first web app to track the 52-week savings challenge
(₹50 in week 1, +₹50 every week, ₹68,900 in week 52) plus 190+ other
savings plans: weekly ladders, reverse ladders, flat weekly, sprints,
daily drops, monthly & step-up plans, payday plans, goal plans up to
₹10 lakh, and envelope challenges — plus a custom plan builder.

## Features
- **Real 2027 calendar** — every deposit shows its actual date (daily / weekly / monthly),
  with a month calendar view. A deposit **unlocks only on its date**: you cannot tick
  next day / next week / next month early (enforced in the UI and on the server).
- **Accounts + free cloud database** — sign up / log in; plans and ticks are saved to
  your login only in Neon PostgreSQL (free tier) via Vercel serverless functions in
  `/api`. Passwords are scrypt-hashed, sessions are httpOnly cookies. Guest mode still
  works on-device and merges into your account when you log in.
- **Reminders** — opt-in push notifications (daily 9 AM IST cron checks due/overdue
  deposits) plus a downloadable `.ics` calendar file with a 9 AM alarm for every
  deposit, importable into Google / Apple Calendar.
- Animated dashboard: progress ring, streaks, milestones, confetti
- Search, category chips, budget filter and sorting for all 196 plans
- Multiple active plans, CSV export, share progress
- Installable PWA, works offline, fully responsive with a mobile bottom nav

## Backend
- `api/auth.js` — signup / login / logout / session check
- `api/state.js` — per-user saved plans (JSONB), future deposits stripped server-side
- `api/push.js` — Web Push subscriptions + VAPID keys (generated once, stored in DB)
- `api/remind.js` — daily reminder cron (`vercel.json`, 03:30 UTC = 9:00 AM IST)
- Requires `DATABASE_URL` env var in Vercel (Neon connection string).

## Run locally
Open `index.html`, or serve the folder: `python3 -m http.server`

## Deploy
Static site — deploy the folder to Vercel/Netlify/GitHub Pages as-is.
