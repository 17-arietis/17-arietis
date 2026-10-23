import { fail } from "./auth.js";

export const playbackExpiresIn = 14400;
let cachedStorage;

export function storageConfig(env = process.env) {
  const endpoint = env.S3_ENDPOINT?.trim();
  const accessKeyId = env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim();
  const bucket = env.S3_BUCKET?.trim();
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket)
    throw fail(503, "尚未完整配置 S3 存储，请检查 S3_* 服务端环境变量");
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      throw new Error();
  } catch {
    throw fail(503, "存储服务地址须为有效的 HTTPS 地址");
  }
  return { endpoint, accessKeyId, secretAccessKey, bucket };
}

async function storage() {
  const config = storageConfig();
  const signature = JSON.stringify(config);
  if (cachedStorage?.signature === signature) return cachedStorage;
  const { S3Client } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    endpoint: config.endpoint,
    region: "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    maxAttempts: 2,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 30000 },
  });
  cachedStorage?.client.destroy();
  cachedStorage = { signature, client, bucket: config.bucket };
  return cachedStorage;
}

export async function getObjectUrl(key) {
  const [{ client, bucket }, { GetObjectCommand }, { getSignedUrl }] = await Promise.all([
    storage(),
    import("@aws-sdk/client-s3"),
    import("@aws-sdk/s3-request-presigner"),
  ]);
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
    expiresIn: playbackExpiresIn,
  });
}

