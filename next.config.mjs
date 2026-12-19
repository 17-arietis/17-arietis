/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["localhost"],
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  experimental: {
    agentUpgrade: "security",
  },
  outputFileTracingExcludes: {
    "/*": ["./.local/development-secret", "./.local/development-secret.*.tmp"],
  },
  serverExternalPackages: [
    "@prisma/client",
    "@prisma/adapter-libsql",
    "@libsql/client",
    "libsql",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
  ],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};
export default nextConfig;
