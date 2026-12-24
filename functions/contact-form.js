/**
 * Contact form — Pages Function. Email via EMAIL_WORKER → uthini-contact-email.
 * Setup: docs/contact-form-email.md
 * Env: CONTACT_TO, CONTACT_FROM, CONTACT_FROM_NAME
 * Optional: TURNSTILE_SECRET_KEY (Cloudflare Turnstile verification)
 */

const LIMITS = {
  name: 200,
  email: 254,
  subject: 300,
  message: 10000,
  company: 200,
  phone: 30,
};
const ENQUIRY_VALUES = new Set(["", "general", "founder", "venture", "consulting", "development", "design", "software", "nexus", "ai", "adm"]);
const CONTACT_PREF_VALUES = new Set(["", "email", "phone", "either"]);
const ENQUIRY_LABELS = {
  general: "General enquiry",
  founder: "Founder partnership",
  venture: "Venture building",
  consulting: "Consulting",
  development: "Development",
  design: "Design",
  software: "Software / Orchestrator",
  nexus: "Uthini Nexus",
  ai: "AI & technology",
  adm: "AI & ADM compliance audit",
};
const CONTACT_PREF_LABELS = {
  email: "Email",
  phone: "Phone",
  either: "Email or phone",
};
const RATE_LIMIT = { max: 5, windowSeconds: 900 };
const MAX_BODY_BYTES = 32768;
const SITE_ORIGINS = new Set(["https://uthini.com", "https://www.uthini.com"]);
const MIN_SUBMIT_MS = 3000;
const MAX_SUBMIT_AGE_MS = 24 * 60 * 60 * 1000;
const FUTURE_SKEW_MS = 5000;
const SPAM_PHRASES = [
  "buy backlinks",
  "guest post",
  "casino",
  "crypto recovery",
  "seo package",
  "rank #1",
];
const SOLICIT_PHRASE_RE = /\b(message me|contact me|dm me|reach me)\b/;

function redirectToContact(params) {
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: `/contact.html?${qs}`,
      "Cache-Control": "no-store",
    },
  });
}

function rejectValidation(logReason, userReason = "validation") {
  console.error("[contact-form] validation failed:", logReason);
  return redirectToContact({ thanks: "0", reason: userReason });
}

function dropSpam(reason) {
  console.warn("[contact-form] dropped spam:", reason);
  return redirectToContact({ thanks: "1" });
}

function sanitize(value) {
  return String(value ?? "")
    .trim()
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/<[^>]*>/g, "");
}

function sanitizeHeaderValue(value) {
  return sanitize(value).replace(/[<>"\\]/g, "");
}

function isValidEmail(email) {
  if (!email || email.length > LIMITS.email) return false;
  if (/[\r\n]/.test(email)) return false;
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);
}

function isValidPhone(phone) {
  if (!phone) return true;
  if (phone.length > LIMITS.phone) return false;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 6 && /^[\d\s()+.\-]+$/.test(phone);
}

function readOptional(formData, name, maxLen, allowed) {
  const value = sanitize(formData.get(name));
  if (!value) return "";
  if (allowed && !allowed.has(value)) return "";
  return value.slice(0, maxLen);
}

function buildEmailBody({ name, email, company, phone, enquiry, contactPref, message }) {
  const lines = [`Name: ${name}`, `Email: ${email}`];
  if (company) lines.push(`Company: ${company}`);
  if (phone) lines.push(`Phone: ${phone}`);
  if (enquiry) lines.push(`Enquiry type: ${ENQUIRY_LABELS[enquiry] || enquiry}`);
  if (contactPref) lines.push(`Preferred contact: ${CONTACT_PREF_LABELS[contactPref] || contactPref}`);
  lines.push("", "Message:", message);
  return lines.join("\n");
}

function isPreviewHost(hostname) {
  return hostname === "pages.dev" || hostname.endsWith(".pages.dev");
}

/**
 * Accept same-origin browser posts, or Origin/Referer matching the live site
 * or a *.pages.dev preview. Reject raw curl/script posts with no origin signals.
 */
function isAllowedRequest(request) {
  if (request.headers.get("Sec-Fetch-Site") === "same-origin") {
    return true;
  }

  for (const header of ["Origin", "Referer"]) {
    const value = request.headers.get(header);
    if (!value) continue;
    try {
      const url = new URL(value);
      if (SITE_ORIGINS.has(url.origin)) return true;
      if (url.protocol === "https:" && isPreviewHost(url.hostname)) return true;
    } catch {
      // Invalid Origin/Referer URL — keep checking other headers.
    }
  }

  return false;
}

/**
 * @returns {string|null} drop reason, or null if timing is acceptable
 */
function getSubmitTimingFailure(tsRaw, now = Date.now()) {
  if (tsRaw == null || String(tsRaw).trim() === "") {
    return "timing-missing";
  }
  const ts = Number(tsRaw);
  if (!Number.isFinite(ts)) {
    return "timing-invalid";
  }
  if (ts > now + FUTURE_SKEW_MS) {
    return "timing-future";
  }
  const age = now - ts;
  if (age < MIN_SUBMIT_MS) {
    return "timing-too-fast";
  }
  if (age > MAX_SUBMIT_AGE_MS) {
    return "timing-too-old";
  }
  return null;
}

/**
 * High-confidence spam signals only — keep false-positive risk near zero
 * for normal Australian business / AI / compliance / venture enquiries.
 * @returns {string|null}
 */
function detectSpamContent(subject, message) {
  const text = `${subject} ${message}`.toLowerCase();

  const urlMatches = text.match(/https?:\/\//g);
  if (urlMatches && urlMatches.length >= 4) {
    return "excessive-urls";
  }

  if (/t\.me\//.test(text)) {
    return "telegram-link";
  }
  if (/wa\.me\//.test(text)) {
    return "whatsapp-link";
  }

  const hasTelegram = /\btelegram\b/.test(text);
  if (hasTelegram && (SOLICIT_PHRASE_RE.test(text) || /(?:^|[\s(,])@\w+/.test(text))) {
    return "telegram-solicit";
  }

  const hasWhatsapp = /\bwhatsapp\b/.test(text);
  if (hasWhatsapp && (SOLICIT_PHRASE_RE.test(text) || /\b(chat|call me)\b/.test(text))) {
    return "whatsapp-solicit";
  }

  for (const phrase of SPAM_PHRASES) {
    if (text.includes(phrase)) {
      return `spam-phrase:${phrase}`;
    }
  }

  return null;
}

function honeypotTriggered(formData) {
  if (sanitize(formData.get("_gotcha"))) return "_gotcha";
  if (sanitize(formData.get("_fax"))) return "_fax";
  if (sanitize(formData.get("website"))) return "website";
  return null;
}

function getClientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function isRateLimited(ip) {
  const cache = caches.default;
  const cacheKey = new Request(`https://rate-limit.internal/${encodeURIComponent(ip)}`);
  const existing = await cache.match(cacheKey);
  const count = existing ? parseInt(await existing.text(), 10) || 0 : 0;

  if (count >= RATE_LIMIT.max) {
    return true;
  }

  await cache.put(cacheKey, new Response(String(count + 1)), {
    expirationTtl: RATE_LIMIT.windowSeconds,
  });
  return false;
}

async function verifyTurnstile(env, token, ip) {
  const secret = String(env.TURNSTILE_SECRET_KEY || "").trim();
  if (!secret) {
    return { skipped: true, ok: true };
  }

  if (!token) {
    return { skipped: false, ok: false };
  }

  const body = new URLSearchParams();
  body.set("secret", secret);
  body.set("response", token);
  if (ip && ip !== "unknown") {
    body.set("remoteip", ip);
  }

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await response.json();
    return { skipped: false, ok: data && data.success === true };
  } catch (err) {
    console.error("[contact-form] turnstile verify failed:", err);
    return { skipped: false, ok: false };
  }
}

async function sendEmail(worker, payload) {
  const response = await worker.fetch(
    new Request("https://email-worker.internal/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
  if (!response.ok) {
    console.error("[contact-form] email worker:", response.status, await response.text());
  }
  return response.ok;
}

export async function onRequestGet() {
  return new Response(null, {
    status: 302,
    headers: { Location: "/contact.html", "Cache-Control": "no-store" },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!isAllowedRequest(request)) {
    return rejectValidation("origin");
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (
    contentType &&
    !contentType.includes("application/x-www-form-urlencoded") &&
    !contentType.includes("multipart/form-data")
  ) {
    return rejectValidation("content-type");
  }

  const contentLength = parseInt(request.headers.get("Content-Length") || "0", 10);
  if (contentLength > MAX_BODY_BYTES) {
    return rejectValidation("body-size");
  }

  const ip = getClientIp(request);
  if (await isRateLimited(ip)) {
    return redirectToContact({ thanks: "0", reason: "send" });
  }

  const to = String(env.CONTACT_TO || "").trim();
  const from = String(env.CONTACT_FROM || "").trim();
  const fromName = sanitizeHeaderValue(env.CONTACT_FROM_NAME || "Uthini Contact");

  if (!to || !from || !isValidEmail(from)) {
    console.error("[contact-form] CONTACT_TO or CONTACT_FROM misconfigured");
    return redirectToContact({ thanks: "0", reason: "send" });
  }

  const recipients = to
    .split(",")
    .map((addr) => addr.trim())
    .filter(Boolean);
  if (!recipients.length || recipients.some((addr) => !isValidEmail(addr))) {
    console.error("[contact-form] CONTACT_TO contains invalid addresses");
    return redirectToContact({ thanks: "0", reason: "send" });
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return rejectValidation("form-data");
  }

  const honeypotField = honeypotTriggered(formData);
  if (honeypotField) {
    return dropSpam(`honeypot:${honeypotField}`);
  }

  const timingFailure = getSubmitTimingFailure(formData.get("_ts"));
  if (timingFailure) {
    return dropSpam(timingFailure);
  }

  const turnstile = await verifyTurnstile(env, sanitize(formData.get("cf-turnstile-response")), ip);
  if (!turnstile.ok) {
    return rejectValidation("turnstile");
  }

  const name = sanitizeHeaderValue(formData.get("name")).slice(0, LIMITS.name);
  const email = sanitize(formData.get("email")).slice(0, LIMITS.email);
  const subject = sanitize(formData.get("subject")).slice(0, LIMITS.subject);
  const message = sanitize(formData.get("message")).slice(0, LIMITS.message);
  const company = readOptional(formData, "company", LIMITS.company);
  const phone = readOptional(formData, "phone", LIMITS.phone);
  const enquiry = readOptional(formData, "enquiry", 32, ENQUIRY_VALUES);
  const contactPref = readOptional(formData, "contact_pref", 16, CONTACT_PREF_VALUES);

  if (!name || !email || !message || !isValidEmail(email)) {
    return rejectValidation("fields");
  }

  if (!isValidPhone(phone)) {
    return rejectValidation("phone");
  }

  const spamReason = detectSpamContent(subject, message);
  if (spamReason) {
    return dropSpam(spamReason);
  }

  const subjectLine = `Uthini Solutions: ${subject || "Enquiry"}`.slice(0, 400);
  const body = buildEmailBody({ name, email, company, phone, enquiry, contactPref, message });

  let sent = false;
  if (!env.EMAIL_WORKER) {
    console.error("[contact-form] EMAIL_WORKER binding missing");
  } else {
    try {
      sent = await sendEmail(env.EMAIL_WORKER, {
        from,
        fromName,
        to,
        replyTo: email,
        replyName: name,
        subject: subjectLine,
        body,
      });
    } catch (err) {
      console.error("[contact-form] send failed:", err);
    }
  }

  if (sent) {
    return redirectToContact({ thanks: "1" });
  }
  return redirectToContact({ thanks: "0", reason: "send" });
}

export {
  isAllowedRequest,
  getSubmitTimingFailure,
  detectSpamContent,
  honeypotTriggered,
  dropSpam,
  MIN_SUBMIT_MS,
  MAX_SUBMIT_AGE_MS,
};
