/**
 * Minimal Resend email helper (no SDK required).
 * Gracefully no-ops and prints links to the dev console when RESEND_API_KEY is unset.
 * Supports EMAIL_TEST_TO override during development/staging.
 */
export async function sendEmail(opts: {
  apiKey?: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  from?: string;
  overrideTo?: string;
}): Promise<{ sent: boolean; reason?: string }> {
  if (!opts.apiKey) {
    if (import.meta.env.DEV) {
      console.log(`[email:noop -> ${opts.to}] ${opts.subject}\n${opts.text}\n`);
    }
    return { sent: false, reason: "no-api-key" };
  }

  const redirected = !!opts.overrideTo && opts.overrideTo !== opts.to;
  const to = opts.overrideTo || opts.to;
  const subject = redirected ? `[test -> ${opts.to}] ${opts.subject}` : opts.subject;
  const text = redirected
    ? `— TEST MODE: originally addressed to ${opts.to}, redirected here. —\n\n${opts.text}`
    : opts.text;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: opts.from || "QuizSpark <onboarding@resend.dev>",
        to: [to],
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        subject,
        text,
      }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `resend-${res.status}` };
  } catch {
    return { sent: false, reason: "network-error" };
  }
}
