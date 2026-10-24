import { Resend } from "resend";

export async function sendVerificationEmail(email, code) {
  // Next.js loads the project-root .env into process.env on the server.
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!key || !from) throw new Error("Mail not configured");
  const resend = new Resend(key);
  const { data, error } = await resend.emails.send(
    {
      from,
      to: [email],
      subject: "17 Arietis · 邮箱验证",
      text: `你的验证码是 ${code}，10 分钟内有效。若非本人操作，请忽略本邮件。`,
      html: `<div style="font-family:system-ui,sans-serif;line-height:1.8"><h2>17 Arietis · 邮箱验证</h2><p>你的验证码是：</p><p style="font-size:28px;font-weight:600;letter-spacing:6px">${code}</p><p>验证码 10 分钟内有效。若非本人操作，请忽略本邮件。</p></div>`,
    },
    { signal: AbortSignal.timeout(10000) },
  );
  if (error || !data?.id) throw new Error("Mail provider rejected");
}
