#!/usr/bin/env node
/**
 * Local verification for contact-form spam hardening.
 * Run: node scripts/verify-contact-form-spam.mjs
 */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modulePath = path.join(__dirname, "..", "functions", "contact-form.js");

const rateCounts = new Map();
globalThis.caches = {
  default: {
    async match(req) {
      const key = typeof req === "string" ? req : req.url;
      const count = rateCounts.get(key);
      if (count == null) return undefined;
      return new Response(String(count));
    },
    async put(req, response, _opts) {
      const key = typeof req === "string" ? req : req.url;
      rateCounts.set(key, parseInt(await response.text(), 10) || 0);
    },
  },
};

const { onRequestPost } = await import(pathToFileURL(modulePath).href);

let emailsSent = 0;
const emailWorker = {
  async fetch() {
    emailsSent += 1;
    return new Response("ok", { status: 200 });
  },
};

const env = {
  CONTACT_TO: "team@uthini.com",
  CONTACT_FROM: "noreply@uthini.com",
  CONTACT_FROM_NAME: "Uthini Contact",
  EMAIL_WORKER: emailWorker,
};

function formBody(fields) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    params.set(key, value);
  }
  return params.toString();
}

async function post(fields, headers = {}) {
  const body = formBody(fields);
  const request = new Request("https://uthini.com/contact-form", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Content-Length": String(Buffer.byteLength(body)),
      Host: "uthini.com",
      ...headers,
    },
    body,
  });
  return onRequestPost({ request, env });
}

function assert(cond, message) {
  if (!cond) {
    throw new Error(message);
  }
}

async function run() {
  const results = [];
  const baseFields = {
    name: "Alex Founder",
    email: "alex@example.com.au",
    subject: "ADM compliance audit enquiry",
    message:
      "We run AI agents on patient scheduling data and need a fixed-scope ADM compliance audit for our Sydney clinic.",
    enquiry: "adm",
    company: "Coastal Health",
    _ts: String(Date.now() - 5000),
  };

  // 1. Legitimate browser POST
  emailsSent = 0;
  rateCounts.clear();
  {
    const res = await post(baseFields, {
      Origin: "https://uthini.com",
      "Sec-Fetch-Site": "same-origin",
    });
    const loc = res.headers.get("Location") || "";
    assert(res.status === 302, "legit: expected 302");
    assert(loc.includes("thanks=1") && !loc.includes("thanks=0"), `legit: expected thanks=1, got ${loc}`);
    assert(emailsSent === 1, `legit: expected 1 email, got ${emailsSent}`);
    results.push("PASS legitimate browser POST → email sent, thanks=1");
  }

  // 2. Raw curl/bot with no Origin/Referer/Sec-Fetch-Site
  emailsSent = 0;
  rateCounts.clear();
  {
    const res = await post(baseFields, {});
    const loc = res.headers.get("Location") || "";
    assert(res.status === 302, "curl: expected 302");
    assert(loc.includes("thanks=0"), `curl: expected thanks=0 reject, got ${loc}`);
    assert(emailsSent === 0, `curl: expected no email, got ${emailsSent}`);
    results.push("PASS raw curl/bot POST (no Origin) → rejected, no email");
  }

  // 3. Instant submit (_ts too recent)
  emailsSent = 0;
  rateCounts.clear();
  {
    const res = await post(
      { ...baseFields, _ts: String(Date.now() - 500) },
      { Origin: "https://uthini.com", "Sec-Fetch-Site": "same-origin" }
    );
    const loc = res.headers.get("Location") || "";
    assert(res.status === 302, "timing: expected 302");
    assert(loc.includes("thanks=1") && !loc.includes("thanks=0"), `timing: expected silent thanks=1, got ${loc}`);
    assert(emailsSent === 0, `timing: expected no email, got ${emailsSent}`);
    results.push("PASS instant POST (_ts < 3s) → silent drop, thanks=1, no email");
  }

  // 4. Telegram solicitation spam
  emailsSent = 0;
  rateCounts.clear();
  {
    const res = await post(
      {
        ...baseFields,
        subject: "Business opportunity",
        message: "Message me on Telegram Darymarket",
      },
      { Origin: "https://uthini.com", "Sec-Fetch-Site": "same-origin" }
    );
    const loc = res.headers.get("Location") || "";
    assert(res.status === 302, "telegram: expected 302");
    assert(loc.includes("thanks=1") && !loc.includes("thanks=0"), `telegram: expected silent thanks=1, got ${loc}`);
    assert(emailsSent === 0, `telegram: expected no email, got ${emailsSent}`);
    results.push('PASS Telegram spam ("Message me on Telegram Darymarket") → silent drop, no email');
  }

  // 5. Honeypot hit
  emailsSent = 0;
  rateCounts.clear();
  {
    const res = await post(
      { ...baseFields, _gotcha: "http://spam.example" },
      { Origin: "https://uthini.com", "Sec-Fetch-Site": "same-origin" }
    );
    const loc = res.headers.get("Location") || "";
    assert(res.status === 302, "honeypot: expected 302");
    assert(loc.includes("thanks=1") && !loc.includes("thanks=0"), `honeypot: expected silent thanks=1, got ${loc}`);
    assert(emailsSent === 0, `honeypot: expected no email, got ${emailsSent}`);
    results.push("PASS honeypot hit → silent drop, thanks=1, no email");
  }

  for (const line of results) {
    console.log(line);
  }
  console.log(`\nAll ${results.length} verification cases passed.`);
}

try {
  await run();
} catch (err) {
  console.error("FAIL:", err.message || err);
  process.exit(1);
}
