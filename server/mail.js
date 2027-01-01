// ============================================================================
// CAPPYLORD V1 — server/mail.js
// Resend HTTPS API ONLY (Render free tier blocks SMTP ports).
// Hard-locked destination: process.env.NOTIFY_EMAIL || process.env.VIRESH_EMAIL (never from model output).
//
// >>> RENDER ENV VARS <<<
//   NOTIFY_EMAIL   -> Viresh's email (where Cappy sends notifications)
//   RESEND_API_KEY -> Resend API key (from resend.com/api-keys)
//   (Aliases supported: VIRESH_EMAIL, EMAIL_API_KEY)
// ============================================================================

import { CONFIG } from './needs.js';

export function getNotifyEmail() {
  return String(process.env.NOTIFY_EMAIL || process.env.VIRESH_EMAIL || '').trim();
}

export function getEmailApiKey() {
  return String(process.env.RESEND_API_KEY || process.env.EMAIL_API_KEY || '').trim();
}

export function canSendNotificationEmail(state, trinidadNow, nowMs = Date.now()) {
  const counters = state.counters || {};
  const emailsToday = counters.emailsDate === trinidadNow.date ? (counters.emailsToday || 0) : 0;

  // Max 5 emails per day, no spam
  if (emailsToday >= (CONFIG.emailDailyCap || 5)) {
    return { allowed: false, reason: 'daily_cap_reached' };
  }

  const lastAt = Number(counters.lastEmailAtMs || 0);
  // 15 min cooldown between notification emails to prevent flooding
  if (lastAt > 0 && nowMs - lastAt < 15 * 60_000) {
    return { allowed: false, reason: 'notification_cooldown_active' };
  }

  return { allowed: true, reason: 'ok' };
}

export const canSendEmail = canSendNotificationEmail;

function cleanPlainLine(str, maxLen) {
  return String(str || '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

export async function sendEmailToViresh({ subject, text }) {
  const apiKey = getEmailApiKey();
  const toEmail = getNotifyEmail();

  if (!apiKey || !toEmail) {
    return { ok: false, error: 'NOTIFY_EMAIL or RESEND_API_KEY missing in Render environment variables' };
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

/**
 * Sends a Cappy-voiced notification email when something important happens.
 * TODO: WhatsApp via WhatsApp Business API later.
 */
export async function sendCappyNotification({ type, title, detail, state, tr }) {
  const check = canSendNotificationEmail(state, tr);
  if (!check.allowed) {
    return { ok: false, skipped: true, reason: check.reason };
  }

  const appLink = 'https://cappy-lord-world.netlify.app';
  let subject = `Cappy update: ${title}`;
  let body = '';

  if (type === 'proposal') {
    subject = `Cappy has a question for you!`;
    body = `Hey Viresh,\n\nI was exploring the island and had a proposal for you: "${title}". Come check out the island app when you have a moment!\n\n${appLink}\n\n- Cappy, your little one`;
  } else if (type === 'build') {
    subject = `I built ${title}!`;
    body = `Hey Viresh,\n\nI built something new on the island: ${title} (${detail}). Come see how it looks by the fire!\n\n${appLink}\n\n- Cappy, your little one`;
  } else if (type === 'stuck') {
    subject = `I need your help, Viresh!`;
    body = `Hey Viresh,\n\nI got turned around near ${detail} and need you to check in on me.\n\n${appLink}\n\n- Cappy, your little one`;
  } else {
    subject = `Note from Cappy`;
    body = `Hey Viresh,\n\n${detail || title}\n\n${appLink}\n\n- Cappy, your little one`;
  }

  const res = await sendEmailToViresh({ subject, text: body });
  if (res.ok) {
    const counters = state.counters || {};
    counters.emailsDate = tr.date;
    counters.emailsToday = (counters.emailsDate === tr.date ? (counters.emailsToday || 0) : 0) + 1;
    counters.lastEmailAtMs = Date.now();
  }
  return res;
}
