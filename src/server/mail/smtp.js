import nodemailer from "nodemailer";

export async function sendMailSMTP(config, message) {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.tlsMode === "implicit",
    requireTLS: config.tlsMode === "starttls",
    auth: { user: config.user, pass: config.password },
    dnsTimeout: 10000,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
  const info = await transport.sendMail(message);
  if (!info.accepted.length) throw new Error("SMTP server did not accept the recipient");
}
