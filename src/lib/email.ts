/**
 * Transactional email helper using Resend's REST API (zero extra dependencies).
 * Configure RESEND_API_KEY (and optionally RESEND_FROM_EMAIL) in .env.local / Vercel.
 */

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendClubPassEmail(params: {
  to: string;
  inviteUrl: string;
  code: string;
}): Promise<{ sent: boolean; id?: string; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY is not configured." };
  }

  const from =
    process.env.RESEND_FROM_EMAIL?.trim() || "GRID <invites@gridapp.win>";
  const safeUrl = escapeHtml(params.inviteUrl);
  const safeCode = escapeHtml(params.code);

  const text = [
    "Your GRID Club Pass is ready.",
    "",
    `Claim your single-use invite: ${params.inviteUrl}`,
    `Invite code: ${params.code}`,
    "",
    "Invite-only. Human-only. No algorithms.",
    "— GRID (https://gridapp.win)",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#090B0F;color:#FFFFFF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#12151C;border:1px solid #222834;border-radius:18px;padding:28px;">
    <tr>
      <td>
        <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;letter-spacing:0.14em;color:#60A5FA;text-transform:uppercase;margin-bottom:10px;">
          GRID · CLUB PASS
        </div>
        <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#FFFFFF;">
          Your invite is ready
        </h1>
        <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#C5CBD6;">
          You're off the waitlist. Use your single-use Club Pass below to join GRID and start your daily streak with your close circle.
        </p>
        <a href="${safeUrl}" style="display:inline-block;background:#2563EB;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:999px;">
          Claim Club Pass &rarr;
        </a>
        <div style="margin-top:20px;padding:12px 14px;background:#0B0D11;border:1px solid #222834;border-radius:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#9CA3AF;">
          Code: <strong style="color:#FFFFFF;">${safeCode}</strong>
        </div>
        <p style="margin:20px 0 0;font-size:12px;line-height:1.5;color:#68707D;">
          Or paste this link in your browser:<br/>
          <a href="${safeUrl}" style="color:#60A5FA;word-break:break-all;">${safeUrl}</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: "Your GRID Club Pass",
        html,
        text,
      }),
    });

    const data = (await res.json()) as { id?: string; message?: string };
    if (!res.ok) {
      return {
        sent: false,
        error: data.message || `Resend returned HTTP ${res.status}.`,
      };
    }

    return { sent: true, id: data.id };
  } catch {
    return { sent: false, error: "Network error while contacting Resend." };
  }
}
