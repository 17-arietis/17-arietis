import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { getPrisma, production } from "./db.js";
import { cleanUser, hasRole } from "./auth.js";
import { authSecret } from "./security.js";
import {
  authenticatePassword,
  verifyRegistration,
  authenticateDemo,
} from "./credentials.js";

// Codes, never exception messages or credentials, may be sent to the browser.
class SignInError extends CredentialsSignin {
  constructor(code) {
    super();
    this.code = code;
  }
}

function authorize(operation, fallback) {
  return async (credentials, request) => {
    const address = production
      ? request.headers.get("x-vercel-forwarded-for") || "unknown"
      : "local";
    try {
      return await operation(credentials, address);
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      const code = error.status === 429
        ? "rate_limited"
        : error.status === 403
          ? "account_disabled"
          : error.status === 409
            ? "email_registered"
            : fallback;
      throw new SignInError(code);
    }
  };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  secret: authSecret(),
  basePath: "/api/auth",
  trustHost: !production || Boolean(process.env.VERCEL || process.env.APP_ORIGIN),
  session: { strategy: "jwt", maxAge: 7 * 86400 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      id: "credentials",
      credentials: { email: {}, password: {} },
      authorize: authorize(authenticatePassword, "invalid_credentials"),
    }),
    Credentials({
      id: "verification",
      credentials: { challengeId: {}, code: {} },
      authorize: authorize(verifyRegistration, "invalid_code"),
    }),
    ...(!production ? [Credentials({
      id: "demo",
      credentials: { role: {} },
      authorize: authorize(authenticateDemo, "invalid_credentials"),
    })] : []),
  ],
  callbacks: {
    async jwt({ token, user }) {
      // Capture the version only at sign-in. Never upgrade an old token to the
      // current database version, including client-triggered session updates.
      if (user) {
        token.sub = user.id;
        token.authVersion = user.authVersion;
      }
      if (!token.sub || !Number.isInteger(token.authVersion)) return null;
      const current = await getPrisma().user.findUnique({
        where: { id: token.sub },
        select: { id: true, email: true, name: true, role: true, authVersion: true },
      });
      if (!hasRole(current, "user") || current.authVersion !== token.authVersion)
        return null;
      token.user = cleanUser(current);
      return token;
    },
    session({ session, token }) {
      return { expires: session.expires, user: token.user };
    },
  },
}));
