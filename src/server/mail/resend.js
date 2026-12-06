import { Resend } from "resend";

export async function sendMailResend(config, message) {
  const resend = new Resend(config.apiKey);
  const { data, error } = await resend.emails.send(message, {
    signal: AbortSignal.timeout(10000),
  });
  if (error || !data?.id) throw new Error("Resend rejected the email");
}
