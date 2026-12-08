# Water District Alerts (Phase 1)

Customer text alerts and problem intake for rural water districts, operated by
Sunflower Plumbing & Excavation. Next.js on Vercel, Supabase (Postgres + PostGIS,
Auth), Twilio SMS, MapLibre with OpenFreeMap tiles.

## What's here

| Path | What it does |
|---|---|
| `/signup/[district]` | Public sign-up: find your address, enter a cell number, agree to texts. One phone can sign up several addresses. |
| `/console` | Operator console: draw the affected area (freehand or point-by-point), write the message, preview recipients, send. |
| `/login` | Operator sign-in by emailed link (no self sign-up). |
| `/api/twilio/inbound` | Twilio webhook for incoming texts: STOP/START/HELP and problem reports. Checks Twilio's signature. |
| `supabase/migrations/` | Database schema, row-level security, and functions. |
| `supabase/seed.sql` | Fake sample district and addresses for dev only. |

Key rule: alerts are keyed on **service location**. A phone signed up for two
addresses inside a drawn area gets two texts, never de-duplicated.

## Dev safety: texts never reach real people

While `SMS_SANDBOX_TO` is set, every outgoing text goes to that number instead
of the subscriber. Set it to Twilio's **Virtual Phone** number (Console →
Messaging → Virtual Phone) so you can see texts without 10DLC registration.
Only remove it in production after the district's 10DLC campaign is approved.

## Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Where to find it | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | no |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → publishable key | no |
| `SUPABASE_SECRET_KEY` | Supabase → API Keys → secret key | **yes** |
| `TWILIO_ACCOUNT_SID` | Twilio Console home | no |
| `TWILIO_API_KEY_SID` / `TWILIO_API_KEY_SECRET` | Twilio → API keys & tokens → create a Standard key | **yes** |
| `TWILIO_AUTH_TOKEN` | Twilio Console home (used only to verify webhook signatures) | **yes** |
| `TWILIO_DEFAULT_FROM` | Your Twilio number, E.164 (e.g. `+16205550123`) | no |
| `SMS_SANDBOX_TO` | Twilio Virtual Phone number, E.164 | no |
| `PUBLIC_BASE_URL` | Optional. The exact base URL Twilio calls, if signatures fail behind a proxy | no |

`NEXT_PUBLIC_*` values are built into the page, so redeploy after changing them.

## Database setup

1. Run `supabase/migrations/*.sql` (Supabase SQL editor or `supabase db push`).
2. For dev, run `supabase/seed.sql`.
3. Supabase → Authentication → URL Configuration: add the Vercel URL(s) and
   `<url>/auth/callback` to Redirect URLs.
4. Add yourself as a user (Authentication → Users → Invite), then:
   ```sql
   insert into operator_districts (user_id, district_id)
   select u.id, d.id from auth.users u, districts d
   where u.email = 'you@example.com' and d.slug = 'district-7';
   ```

## Twilio webhook and Vercel Deployment Protection

Preview and `*.vercel.app` URLs are behind Vercel Authentication, which would
block Twilio. Create a bypass secret (Vercel → Project → Settings → Deployment
Protection → Protection Bypass for Automation) and set the number's incoming
message webhook to:

```
https://<deployment-url>/api/twilio/inbound?x-vercel-protection-bypass=<secret>
```

## Local development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```
