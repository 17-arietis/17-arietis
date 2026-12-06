export function clearMailEnvironment() {
  // Prisma can load .env. Empty values keep tests isolated from real credentials.
  Object.assign(process.env, {
    MAIL_PROVIDER: "",
    MAIL_FROM: "",
    RESEND_API_KEY: "",
    SMTP_HOST: "",
    SMTP_PORT: "",
    SMTP_TLS_MODE: "",
    SMTP_USER: "",
    SMTP_PASS: "",
  });
}
