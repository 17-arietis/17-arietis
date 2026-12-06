const smtpKeys = ["SMTP_HOST", "SMTP_PORT", "SMTP_TLS_MODE", "SMTP_USER", "SMTP_PASS"];

function required(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Mail configuration requires ${name}`);
  return value;
}

export function mailConfig(env = process.env) {
  const provider = env.MAIL_PROVIDER?.trim() || (env.RESEND_API_KEY?.trim() ? "resend" : "");
  if (!provider) {
    if (smtpKeys.some((key) => env[key]?.trim()))
      throw new Error("Set MAIL_PROVIDER=smtp to use SMTP settings");
    return null;
  }

  if (provider === "resend") {
    return {
      provider,
      from: required(env, "MAIL_FROM"),
      apiKey: required(env, "RESEND_API_KEY"),
    };
  }

  if (provider !== "smtp") throw new Error("MAIL_PROVIDER must be resend or smtp");
  const portValue = required(env, "SMTP_PORT");
  const port = Number(portValue);
  if (!/^\d+$/.test(portValue) || port < 1 || port > 65535)
    throw new Error("SMTP_PORT must be an integer from 1 to 65535");
  const tlsMode = required(env, "SMTP_TLS_MODE");
  if (tlsMode !== "implicit" && tlsMode !== "starttls")
    throw new Error("SMTP_TLS_MODE must be implicit or starttls");
  if (!env.SMTP_PASS?.trim()) throw new Error("Mail configuration requires SMTP_PASS");

  return {
    provider,
    from: required(env, "MAIL_FROM"),
    host: required(env, "SMTP_HOST"),
    port,
    tlsMode,
    user: required(env, "SMTP_USER"),
    password: env.SMTP_PASS,
  };
}
