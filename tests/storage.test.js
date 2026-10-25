import test from "node:test";
import assert from "node:assert/strict";
import { s3StorageConfig, getS3SignedObjectUrl } from "../src/server/storage.js";

const s3 = {
  S3_ENDPOINT: "https://s3.example.com",
  S3_ACCESS_KEY_ID: "test-access",
  S3_SECRET_ACCESS_KEY: "test-secret",
  S3_BUCKET: "test-private",
};
test("storage accepts S3 credentials and rejects incomplete or insecure settings", async () => {
  assert.deepEqual(s3StorageConfig(s3), {
    endpoint: s3.S3_ENDPOINT, accessKeyId: s3.S3_ACCESS_KEY_ID,
    secretAccessKey: s3.S3_SECRET_ACCESS_KEY, bucket: s3.S3_BUCKET,
  });
  assert.throws(() => s3StorageConfig({}), { status: 503 });
  assert.throws(() => s3StorageConfig({ ...s3, S3_ENDPOINT: "http://insecure.invalid" }), { status: 503 });
  assert.throws(() => s3StorageConfig({ S3_BUCKET: "private" }), { status: 503 });

  const names = Object.keys(s3);
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    for (const name of names) delete process.env[name];
    Object.assign(process.env, s3);
    const signed = new URL(await getS3SignedObjectUrl("video/中文 episode.mp4"));
    assert.equal(signed.hostname, "s3.example.com");
    assert.equal(decodeURIComponent(signed.pathname), "/test-private/video/中文 episode.mp4");
    assert.equal(signed.searchParams.get("X-Amz-Expires"), "14400");
    assert.ok(signed.searchParams.get("X-Amz-Signature"));
    assert.ok(!signed.href.includes(s3.S3_SECRET_ACCESS_KEY));
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
