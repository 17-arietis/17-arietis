import test from "node:test";
import assert from "node:assert/strict";
import { uploadFile } from "../src/lib/files/upload.js";
import { createUpload, readUploadTicket } from "../src/server/storage/uploads.js";

test("the browser passes only metadata to prepare and sends the file with the signed headers", async (t) => {
  const file = new File(["[Events]"], "校对.ass", { type: "application/octet-stream" });
  const headers = { "Content-Type": "text/plain", "If-None-Match": "*" };
  const url = "https://storage.example.invalid/task-files/1/test.ass";
  const progress = [];
  let requests = 0;
  const original = globalThis.XMLHttpRequest;
  t.after(() => {
    if (original === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = original;
  });
  globalThis.XMLHttpRequest = class {
    upload = {};
    headers = {};
    open(method, target) {
      requests++;
      assert.equal(method, "PUT");
      assert.equal(target, url);
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    send(body) {
      assert.equal(body, file);
      assert.deepEqual(this.headers, headers);
      assert.equal(this.timeout, 60_000);
      this.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 });
      this.status = 200;
      this.onload();
    }
  };
  await assert.rejects(uploadFile(file, async () => ({ error: "拒绝上传" })), /拒绝上传/);
  assert.equal(requests, 0);
  const ticket = await uploadFile(file, async (metadata) => {
    assert.deepEqual(metadata, { name: file.name, size: file.size, type: file.type });
    return { url, headers, expiresIn: 60, ticket: "saved-ticket" };
  }, (value) => progress.push(value));
  assert.equal(requests, 1);
  assert.deepEqual(progress, [50]);
  assert.equal(ticket, "saved-ticket");
});

test("the signed upload and ticket share a lifetime and the ticket is bound to its purpose", async (t) => {
  Object.assign(process.env, {
    S3_ENDPOINT: "https://s3.example.com", S3_ACCESS_KEY_ID: "test",
    S3_SECRET_ACCESS_KEY: "secret", S3_BUCKET: "private",
  });
  const member = { id: "member", role: "member" };
  const descriptor = { kind: "task", taskId: 1, stage: "timing", key: "task-files/1/a.ass", size: 123, contentType: "text/plain" };
  const request = await createUpload(member, descriptor);
  const params = new URL(request.url).searchParams;
  assert.equal(Number(params.get("X-Amz-Expires")), request.expiresIn);
  for (const name of Object.keys(request.headers)) {
    assert.ok(params.get("X-Amz-SignedHeaders").split(";").includes(name.toLowerCase()));
  }
  assert.throws(() => readUploadTicket(member, request.ticket, "poster"), { status: 400 });
  const data = readUploadTicket(member, request.ticket, "task");
  assert.equal(data.stage, "timing");
  t.mock.method(Date, "now", () => data.expires);
  assert.throws(() => readUploadTicket(member, request.ticket, "task"), { status: 403 });
});
