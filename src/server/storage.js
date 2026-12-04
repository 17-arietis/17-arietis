import { S3Client, GetObjectCommand, PutObjectCommand, HeadObjectCommand, CopyObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { fail } from "../lib/errors.js";

export const playbackExpiresIn = 14400;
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

export async function getS3SignedObjectUrl(key, filename) {
  const { client, bucket } = storage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key,
    ...(filename ? { ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}` } : {}),
  }), {
    expiresIn: playbackExpiresIn,
  });
}

export async function signTaskUpload(key, size, contentType) {
  const { client, bucket } = storage();
  return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentLength: size, ContentType: contentType }), { expiresIn: 3600 });
}

export async function readTaskSubtitle(key) {
  const limit = 10 * 1024 ** 2;
  const { client, bucket } = storage();
  const object = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { abortSignal: AbortSignal.timeout(30000) },
  );
  const chunks = [];
  let size = 0;
  try {
    if (object.ContentLength > limit) throw fail(400, "字幕文件超过 10 MiB");
    if (!object.Body) throw fail(502, "无法读取字幕文件");
    for await (const chunk of object.Body) {
      size += chunk.length;
      if (size > limit) throw fail(400, "字幕文件超过 10 MiB");
      chunks.push(chunk);
    }
  } finally {
    object.Body?.destroy?.();
  }
  const bytes = Buffer.concat(chunks);
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw fail(400, "字幕编码无法识别，请将 ASS 保存为 UTF-8 后重新上传");
  }
}

export async function finalizeTaskUpload(source, key, size) {
  const { client, bucket } = storage();
  const object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: source }));
  if (object.ContentLength !== size) throw fail(400, "文件大小不符，请重新上传");
  await client.send(new CopyObjectCommand({ Bucket: bucket, Key: key,
    CopySource: `${bucket}/${source.split('/').map(encodeURIComponent).join('/')}`,
    CopySourceIfMatch: object.ETag,
  }));
}
