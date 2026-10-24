import test from "node:test";
import assert from "node:assert/strict";
import { cleanUser } from "../src/server/dto/users.js";
import { videoDto } from "../src/server/dto/videos.js";
import { seriesDto } from "../src/server/dto/series.js";
import { projectDto } from "../src/server/dto/projects.js";

test("DTOs exclude internal columns, including future fields and related user secrets", () => {
  const date = new Date("2026-10-24T00:00:00Z");
  const secret = { password: "private-hash", authVersion: 7, internalNote: "private" };
  const user = { id: "user", name: "用户", email: "user@example.invalid", role: "user", ...secret };
  const video = {
    id: "video", title: "视频", episode: "01", duration: "10:00",
    poster: "", externalUrl: "", seriesId: "series", tags: '["访谈"]',
    publishedAt: date, objectKey: "private/video.mp4", subtitleKey: "private/sub.vtt",
    ...secret,
  };
  const outputs = [
    cleanUser(user),
    videoDto(video, user),
    videoDto(video, { role: "admin" }),
    seriesDto({ id: "series", name: "系列", tags: "[]", videos: [{ publishedAt: date }], ...secret }),
    projectDto({
      id: 1, title: "项目", createdAt: date, updatedAt: date, creator: user,
      tasks: [{ id: 1, stage: "translation", status: "done", userId: user.id, assignee: user }],
      ...secret,
    }),
  ];
  for (const output of outputs) {
    const json = JSON.stringify(output);
    for (const key of Object.keys(secret)) assert.equal(json.includes('"' + key + '"'), false);
  }
  assert.equal(Object.hasOwn(outputs[1], "objectKey"), false);
  assert.equal(Object.hasOwn(outputs[1], "subtitleKey"), false);
  assert.equal(outputs[1].hasLocalSource, true);
  assert.equal(outputs[2].objectKey, video.objectKey);
  assert.equal(outputs[2].subtitleKey, video.subtitleKey);
  assert.equal(outputs[3].episodeCount, 1);
  assert.equal(outputs[3].latestPublishedAt, date.toISOString());
  assert.equal(outputs[4].progress, 100);
  assert.deepEqual(outputs[4].members, [{ id: user.id, name: user.name }]);
});
