import { config } from "../config.js";

/** Send one email from Nix's AgentMail inbox. Throws if AgentMail isn't set up or refuses. */
export async function sendMail(to: string, subject: string, text: string, html: string): Promise<void> {
  const res = await fetch(`${config.agentmailBaseUrl}/v0/inboxes/${encodeURIComponent(config.agentmailInbox)}/messages/send`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(config.agentmailApiKey && { authorization: `Bearer ${config.agentmailApiKey}` }) },
    body: JSON.stringify({ to, subject, text, html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`AgentMail failed: ${res.status} ${await res.text()}`);
}

export const mailReady = () => Boolean(config.agentmailBaseUrl && config.agentmailInbox);

/**
 * Email the sign-in code. Without AgentMail (local dev), the code goes to the server log instead.
 * If sending fails, the error is rethrown so the person can be told to try again.
 */
export async function sendSignInCode(email: string, code: string, log: (msg: string) => void): Promise<void> {
  if (!mailReady()) {
    log(`Sign-in code for ${email} (AgentMail not set up, so it's logged here): ${code}`);
    return;
  }
  const text = `Your Nix sign-in code is ${code}\n\nType it into Nix to sign in. It expires in 10 minutes. If you didn't ask for it, ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;color:#1C1548;max-width:480px">
<p>Your Nix sign-in code:</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;background:#FFD23F;display:inline-block;padding:10px 18px;border-radius:12px;border:2px solid #1C1548">${code}</p>
<p style="color:#555">Type it into Nix to sign in. It expires in 10 minutes. If you didn't ask for it, ignore this email.</p></div>`;
  await sendMail(email, `${code} is your Nix sign-in code`, text, html);
}
