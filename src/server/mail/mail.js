import { sendMailResend } from "./resend.js";
import { sendMailSMTP } from "./smtp.js";

export function sendMail(config, message) {
  const adapter = config.provider === "smtp" ? sendMailSMTP : sendMailResend;
  return adapter(config, message);
}

export async function sendVerificationEmail(email, code, config) {
  await sendMail(config, {
    from: config.from,
    to: [email],
    subject: "17 Arietis · 邮箱验证",
    text: `你的验证码是 ${code}，10 分钟内有效。若非本人操作，请忽略本邮件。`,
    html: `<div style="font-family:system-ui,sans-serif;line-height:1.8"><h2>17 Arietis · 邮箱验证</h2><p>你的验证码是：</p><p style="font-size:28px;font-weight:600;letter-spacing:6px">${code}</p><p>验证码 10 分钟内有效。若非本人操作，请忽略本邮件。</p></div>`,
  });
}
