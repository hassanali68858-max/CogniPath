// Sends the welcome email after sign-up. Server side only (called from app/api/signup/route.ts).
//
// It uses an email service's web API, so no extra npm package is needed. Pick one with an env var:
//   BREVO_API_KEY   (https://www.brevo.com, free plan; verify one sender address, no domain needed)
//   RESEND_API_KEY  (https://resend.com; needs a verified domain to email other people)
// plus EMAIL_FROM (the verified sender address) and optionally EMAIL_FROM_NAME and APP_URL.
// With no key set nothing is sent and sign-up works exactly as before.

const FROM_NAME = process.env.EMAIL_FROM_NAME ?? 'CogniPath';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function welcomeEmail(name: string, appUrl: string) {
  const hello = name ? `Hi ${name},` : 'Hi,';
  const subject = name ? `Welcome to CogniPath, ${name}!` : 'Welcome to CogniPath!';
  const steps = [
    'Finish your profile: your studies, career goals, interests and free time.',
    'Tutor: check your study progress and try a practice quiz.',
    'Career: upload your CV (PDF) and see jobs that fit you.',
    'Events: find events that match your interests.',
    'Plan: review your week and accept what works for you.',
  ];
  const text = [
    hello,
    '',
    'Welcome to CogniPath! Your account is ready. One plan for your study, career and social life, and you always decide.',
    '',
    'Good first steps:',
    ...steps.map((s) => `- ${s}`),
    '',
    `Open CogniPath: ${appUrl}`,
    '',
    'If you did not create this account, you can ignore this email.',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:28px">
<tr><td>
<p style="font-size:20px;font-weight:bold;margin:0 0 16px">CogniPath</p>
<p style="margin:0 0 12px">${esc(hello)}</p>
<p style="margin:0 0 16px;line-height:1.5">Welcome to CogniPath! Your account is ready. One plan for your study, career and social life, and you always decide.</p>
<p style="margin:0 0 8px;font-weight:bold">Good first steps</p>
<ul style="margin:0 0 20px;padding-left:20px;line-height:1.6">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
<p style="margin:0 0 20px"><a href="${esc(appUrl)}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">Open CogniPath</a></p>
<p style="margin:0;font-size:12px;color:#64748b">If you did not create this account, you can ignore this email.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

/** Sends the welcome email. Never throws: a failed email must not break sign-up. */
export async function sendWelcomeEmail(to: string, name: string, appUrl: string): Promise<void> {
  const from = process.env.EMAIL_FROM;
  const brevo = process.env.BREVO_API_KEY;
  const resend = process.env.RESEND_API_KEY;
  if (!from || (!brevo && !resend)) return; // email not set up
  const { subject, text, html } = welcomeEmail(name, appUrl);
  try {
    const res = brevo
      ? await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': brevo, 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ sender: { name: FROM_NAME, email: from }, to: [{ email: to, name: name || undefined }], subject, htmlContent: html, textContent: text }),
          signal: AbortSignal.timeout(10_000),
        })
      : await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: `Bearer ${resend}`, 'content-type': 'application/json' },
          body: JSON.stringify({ from: `${FROM_NAME} <${from}>`, to: [to], subject, html, text }),
          signal: AbortSignal.timeout(10_000),
        });
    if (!res.ok) console.error(`Welcome email was not sent (${res.status}): ${(await res.text()).slice(0, 200)}`);
  } catch (err) {
    console.error('Welcome email was not sent:', (err as Error).message);
  }
}
