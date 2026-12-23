# Contact form email

Pages cannot send email. This repo uses:

1. **`uthini-contact-email` Worker** — `[[send_email]]` in `workers/contact-email/wrangler.toml`
2. **Pages Function** — calls the Worker via `EMAIL_WORKER` in root `wrangler.toml`

Guide: [Send emails (Email Service)](https://developers.cloudflare.com/email-service/get-started/send-emails/)

## Setup

1. **Email Sending** — Cloudflare → **Email Sending** → onboard `uthini.com` (SPF/DKIM DNS)
2. **Deploy** — push to `main` (GitHub Actions deploys Worker + Pages)
3. **Pages env vars** (Workers & Pages → uthini → Settings → Variables → Production):

| Variable | Example |
|----------|---------|
| `CONTACT_TO` | `you@gmail.com, other@gmail.com` |
| `CONTACT_FROM` | `noreply@uthini.com` |
| `CONTACT_FROM_NAME` | `Uthini Contact` |
| `TURNSTILE_SECRET_KEY` | *(optional)* Cloudflare Turnstile secret — leave unset to skip CAPTCHA |

4. **Test** — https://uthini.com/contact.html

## Spam controls

The Pages Function (`functions/contact-form.js`) silently drops likely spam (honeypot hit, submit faster than ~3s after page load, high-confidence content heuristics) with a fake success redirect to `/contact.html?thanks=1`, so bots do not learn they were blocked. Raw POSTs without `Sec-Fetch-Site: same-origin` or a matching `Origin`/`Referer` are rejected.

### Optional Cloudflare Turnstile

Turnstile is ready but inactive until you set a secret:

1. Cloudflare Dashboard → **Turnstile** → create a widget for `uthini.com` (and `www.uthini.com` / preview hosts as needed).
2. Add the widget site key to the contact form markup (widget script + `cf-turnstile` element) when you are ready to show CAPTCHA to visitors.
3. Set Pages env var `TURNSTILE_SECRET_KEY` to the widget’s **secret key**.
4. Redeploy. When the secret is present, the function verifies `cf-turnstile-response` via Cloudflare’s siteverify API; when it is absent, verification is skipped and the form works without CAPTCHA.

## Troubleshooting

| Log | Fix |
|-----|-----|
| `EMAIL_WORKER binding missing` | Redeploy; Worker must exist before Pages binding works |
| `email worker error: 500` | Domain not onboarded in Email Sending, or invalid `CONTACT_FROM` |
| `dropped spam: …` | Expected for bots/honeypots/timing/heuristics — no email sent |
| `validation failed: turnstile` | Widget token missing/invalid, or `TURNSTILE_SECRET_KEY` mismatch |
| Auth error in CI | API token needs **Workers Scripts** + **Cloudflare Pages** → Edit (see README) |
