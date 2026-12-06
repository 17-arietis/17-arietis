import test from "node:test";
import assert from "node:assert/strict";
import { mailConfig } from "../src/server/mail/config.js";

const from = "17 Arietis <verify@example.invalid>";
const smtp = {
  MAIL_PROVIDER: "smtp",
  MAIL_FROM: from,
  SMTP_HOST: "smtp.example.invalid",
  SMTP_PORT: "465",
  SMTP_TLS_MODE: "implicit",
  SMTP_USER: "verify@example.invalid",
  SMTP_PASS: " password with spaces ",
};

test("mail configuration supports development preview and preserves legacy Resend selection", () => {
  assert.equal(mailConfig({ MAIL_FROM: from }), null);
  assert.deepEqual(mailConfig({ MAIL_FROM: from, RESEND_API_KEY: " re_test " }), {
    provider: "resend",
    from,
    apiKey: "re_test",
  });
  assert.equal(mailConfig({ ...smtp, MAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test" }).provider, "resend");
});

test("mail configuration validates the selected adapter without falling back", () => {
  assert.deepEqual(mailConfig({ ...smtp, RESEND_API_KEY: "re_unused" }), {
    provider: "smtp",
    from,
    host: "smtp.example.invalid",
    port: 465,
    tlsMode: "implicit",
    user: "verify@example.invalid",
    password: " password with spaces ",
  });
  assert.throws(() => mailConfig({ MAIL_PROVIDER: "other" }), /MAIL_PROVIDER/);
  assert.throws(() => mailConfig({ ...smtp, MAIL_PROVIDER: "" }), /MAIL_PROVIDER/);
  assert.throws(() => mailConfig({ ...smtp, SMTP_PORT: "65536" }), /SMTP_PORT/);
  assert.throws(() => mailConfig({ ...smtp, SMTP_TLS_MODE: "none" }), /SMTP_TLS_MODE/);
  assert.throws(() => mailConfig({ ...smtp, SMTP_PASS: "", RESEND_API_KEY: "re_unused" }), /SMTP_PASS/);
});
