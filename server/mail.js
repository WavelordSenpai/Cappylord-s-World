// ============================================================================
// CAPPYLORD V1 — server/mail.js
// Resend HTTPS API ONLY (Render free tier blocks SMTP ports).
// Hard-locked destination: process.env.VIRESH_EMAIL (never from model output).
//
// >>> RENDER ENV VAR <<<
// Paste RESEND_API_KEY in Render Dashboard -> Environment -> Add Environment Variable
//   Key:   RESEND_API_KEY
//   Value: re_xxxxxxxxxxxx (from resend.com/api-keys)
//   Key:   VIRESH_EMAIL
//   Value: your verified email address on Resend
// ============================================================================

import { CONFIG } from './needs.js';

export function canSendEmail(state, trinidadNow, nowMs = Date.now()) {
  const counters = state.counters || {};
  const emailsToday = counters.emailsDate === trinidadNow.date ? (counters.emailsToday || 0) : 0;

  if (emailsToday >= CONFIG.emailDailyCap) {
    return { allowed: false, reason: 'daily_cap_reached' };
  }

  const lastAt = Number(counters.lastEmailAtMs || 0);
  if (lastAt > 0 && nowMs - lastAt < CONFIG.emailCooldownMs) {
    return { allowed: false, reason: 'cooldown_4h_active' };
  }

  const hasUrgentWant = (state.wants || []).some(
    (w) => Number(w.importance || 0) >= CONFIG.emailWantImportanceMin
  );
  const veryLonely = Number(state.needs?.loneliness || 0) > CONFIG.emailLonelinessMin;

  if (!hasUrgentWant && !veryLonely) {
    return { allowed: false, reason: 'trigger_not_met' };
  }

  return { allowed: true, reason: veryLonely ? 'loneliness_high' : 'urgent_want' };
}

function cleanPlainLine(str, maxLen) {
  return String(str || '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export async function sendEmailToViresh({ subject, text }) {
  // Paste RESEND_API_KEY and VIRESH_EMAIL in Render Environment Variables
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const toEmail = String(process.env.VIRESH_EMAIL || '').trim();

  if (!apiKey || !toEmail) {
    return { ok: false, error: 'RESEND_API_KEY or VIRESH_EMAIL missing' };
  }

  const safeSubject = cleanPlainLine(subject || 'Note from CAPPYLORD', 100);
  const safeText = String(text || '').trim().slice(0, 1500);
  if (!safeText) {
    return { ok: false, error: 'empty_email_body' };
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: 'onboarding@resend.dev',
        to: [toEmail], // NEVER taken from model output
        subject: safeSubject,
        text: safeText,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).slice(0, 200);
      } catch {
        detail = '';
      }
      return { ok: false, status: res.status, error: `resend_${res.status}: ${detail}` };
    }

    const data = await res.json();
    return { ok: true, id: data?.id || null };
  } catch (err) {
    return { ok: false, error: `resend_network: ${err?.message || 'failed'}` };
  }
}
