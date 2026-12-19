import { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fail } from "../../lib/errors.js";

export const readUrlExpiresIn = 14_400;
let cachedStorage;

export function s3StorageConfig(env = process.env) {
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

function storage() {
  const config = s3StorageConfig();
  const signature = JSON.stringify(config);
  if (cachedStorage?.signature !== signature) {
    const client = new S3Client({
      endpoint: config.endpoint,
      region: "auto",
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      maxAttempts: 2,
      requestHandler: { connectionTimeout: 5000, requestTimeout: 30000 },
    });
    cachedStorage?.client.destroy();
    cachedStorage = { signature, client, bucket: config.bucket };
  }
  return cachedStorage;
}

export async function presignGet(key, { filename, expiresIn = readUrlExpiresIn } = {}) {
  const { client, bucket } = storage();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: filename
      ? `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
      : undefined,
  });
  return getSignedUrl(client, command, { expiresIn });
}

export async function presignPut({ key, size, contentType }, expiresIn) {
  const { client, bucket } = storage();
  const headers = { "Content-Type": contentType, "If-None-Match": "*" };
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentLength: size,
    ContentType: headers["Content-Type"],
    IfNoneMatch: headers["If-None-Match"],
  });
  const url = await getSignedUrl(client, command, {
    expiresIn,
    signableHeaders: new Set(Object.keys(headers).map((name) => name.toLowerCase())),
  });
  return { url, headers, expiresIn };
}

export async function headObject(key) {
  const { client, bucket } = storage();
  const object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return { size: object.ContentLength, contentType: object.ContentType };
}

// Full reads reject oversized objects. Prefix reads stop at the limit even
// when the storage provider ignores the Range header.
export async function readObject(key, { maxBytes, prefix = false }) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0)
    throw new RangeError("Invalid object read limit");
  const { client, bucket } = storage();
  const object = await client.send(
    new GetObjectCommand({
      Bucket: bucket, Key: key,
      ...(prefix ? { Range: `bytes=0-${maxBytes - 1}` } : {}),
    }),
    { abortSignal: AbortSignal.timeout(30000) },
  );
  const chunks = [];
  let size = 0;
  try {
    if (!prefix && object.ContentLength > maxBytes) throw fail(400, "文件超过读取上限");
    if (!object.Body) throw fail(502, "无法读取存储文件");
    for await (const chunk of object.Body) {
      if (prefix && size + chunk.length >= maxBytes) {
        chunks.push(chunk.subarray(0, maxBytes - size));
        break;
      }
      size += chunk.length;
      if (size > maxBytes) throw fail(400, "文件超过读取上限");
      chunks.push(chunk);
    }
  } finally {
    object.Body?.destroy?.();
  }
  return Buffer.concat(chunks);
}
