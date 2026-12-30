# Aurelia: multi-location med spa CRM (proof of concept)

Self-contained Next.js app. All people, numbers and reviews are fictional demo data.

## Run it

```bash
npm install
npm run dev        # http://localhost:3200
npm test           # voice API checks against the running dev server
```

Local logins (password `glow-demo`): `owner@`, `manager1@`, `frontdesk1@`, `provider1@` at `glow.demo`.

## Deploy to Cloudflare (Workers + D1)

Needs the Workers Paid plan: the dashboard does more work per request than the free plan's CPU limit is likely to allow.

**From the dashboard (no tokens to share):** Workers & Pages, Create, Import a repository, then
- Root directory: `medspa-crm`
- Build command: `npm run cf:build`
- Deploy command: `npm run cf:deploy`
- Branch: the one holding this folder

**Or from your computer:**
```bash
cd medspa-crm && npm install && npx wrangler login && npm run cf:build && npm run cf:deploy
```

Then, **before opening the site**, add three secrets (Worker, Settings, Variables and Secrets):
`MEDSPA_SESSION_SECRET`, `MEDSPA_DEMO_PASSWORD`, `MEDSPA_VOICE_API_KEY`. See `.env.example`.
The D1 database is created on first deploy and the demo data on first visit.

## Connect the voice agent

Sign in as owner and open **Voice agent**: it lists the URLs, the tools and suggested agent instructions.
Send `Authorization: Bearer <MEDSPA_VOICE_API_KEY>`.

- Vapi: set the server URL to `/api/voice/vapi`; get function definitions from `/api/voice/manifest`.
- Retell: point custom functions and the call webhook at `/api/voice/retell`, and set `RETELL_API_KEY`.

## Before any real patient data

This is a demo. It is not HIPAA compliant. At minimum you would need: signed BAAs with hosting, voice, SMS and AI vendors;
a real database with per-row records and backups (the demo stores one document); multi-factor sign-in;
durable rate limiting; access logging; and a security review. See `PARITY.md` for what is and is not built.
