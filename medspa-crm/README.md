# Aurelia: multi-location med spa CRM (proof of concept)

Self-contained Next.js app. All people, numbers and reviews are fictional demo data.

## Run it

```bash
npm install
npm run dev        # http://localhost:3200
npm test           # voice API checks against the running dev server
npm run test:wiring  # texting, jobs and webhooks; start the server after `. scripts/wiring.env`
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
A cron trigger in `wrangler.jsonc` runs the scheduled jobs every 10 minutes once `MEDSPA_JOBS_KEY` is set.
The D1 database is created on first deploy and the demo data on first visit.

## Connect the voice agent

Sign in as owner and open **Voice agent**: it lists the URLs, the tools and suggested agent instructions.
Send `Authorization: Bearer <MEDSPA_VOICE_API_KEY>`.

- Vapi: set the server URL to `/api/voice/vapi`; get function definitions from `/api/voice/manifest`.
- Deposit links: the agent can text one with `send_deposit_link` (Stripe test keys, Twilio allow list, `MEDSPA_PUBLIC_URL`). Set `MEDSPA_CURRENCY=cad` for Canada.
- Dispositions (Vapi): add `disposition` to the assistant's structured data output; values are in `src/lib/types.ts`.
- Retell: point custom functions and the call webhook at `/api/voice/retell`, and set `RETELL_API_KEY`.

## Connect texting and deposits (optional)

You create the accounts and keys; variable names are in `.env.example`. The owner's **Connections** page shows what is on and which address to paste where.

- **Twilio:** texts are only ever sent to numbers in `MEDSPA_SMS_ALLOWLIST`, so demo data cannot text strangers. STOP and START are honoured.
- **Stripe:** test keys only (`sk_test_`). Online booking then asks for a deposit on Stripe's hosted page.

Neither has been run against the real provider yet: the tests use a local stand-in for Twilio and signed sample events for Stripe.

## Google Sheets (sheet of truth)

Set the three Google variables in `.env.example`, share a blank sheet with the service account, then press **Sync Google Sheet now** on Connections (the scheduled job also syncs).
You edit **Products**, **Purchases** and **Shelf counts**; the CRM rewrites the other tabs. Screening answers and photos are never sent. Not yet run against real Google: `npm run test:sheets` uses a local stand-in.

## Replacing a spa's booking system

- **Booking setup:** opening hours, rooms, weekly shifts, time off, service length, price and clean-up time. Online booking, the front desk and the voice agent all use the same rules.
- **Client links:** `/visit/<signed token>` lets a client confirm, move or cancel. The link is added to booking texts when `MEDSPA_PUBLIC_URL` is set.
- **Import and export:** CSV for clients, appointments and prepaid packages. Check first, then import. Loading a file twice adds nothing. Services that do not exist are created; providers must be added under Team first.
- **Front desk, commission:** `/desk` lists what is waiting and any double bookings; `/pay` shows commission with every line behind it.

### Keeping their system instead (connector)

Set `MEDSPA_CONNECTOR_KEY` (24+ characters), then `POST /api/connector` with `Authorization: Bearer <key>`:

```json
{ "source": "oldsys",
  "clients": [{ "id": "c1", "name": "A Client", "phone": "9055550100", "location": "Location name" }],
  "appointments": [{ "id": "a1", "clientId": "c1", "location": "Location name", "service": "Service name",
    "provider": "Provider name", "start": "2027-01-05T15:00:00-05:00", "status": "booked" }],
  "window": { "from": "2027-01-01T00:00:00-05:00", "to": "2027-01-31T23:59:00-05:00" } }
```

The other system wins. Records are matched by id, so resending is safe. After writing, each record is read back and compared; anything rejected, mismatched, missing from the source (within `window`) or a day without data shows on Front desk and Connections. It detects differences; it cannot guarantee the source itself is right. Something still has to fetch from that system and call this address, which depends on what it offers (API, webhooks or scheduled export).

## Before any real patient data

This is a demo. It is not HIPAA compliant. At minimum you would need: signed BAAs with hosting, voice, SMS and AI vendors;
a real database with per-row records and backups (the demo stores one document); multi-factor sign-in;
durable rate limiting; access logging; and a security review. See `PARITY.md` for what is and is not built.

Before a spa switches over: all data is still one compressed record, which is fine for a demo but not for a live business (Cloudflare D1 caps a row at about 2 MB, and there are no backups or per-record history). It needs a proper database first. Also missing: card on file and charging late-cancel fees, checkout with tax, tips, discounts and invoices, recurring membership billing, email, intake forms with signatures, gift cards, password reset and two-step sign-in.
