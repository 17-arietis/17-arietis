import test from "node:test";
import assert from "node:assert/strict";
import { nextEpisode, formatPlaybackTime } from "../src/lib/playback.js";

test("playback queue follows the supplied series order and stops at its end", () => {
  const episodes = [{ id: "first" }, { id: "second", hasLocalSource: false }, { id: "third" }];
  assert.equal(nextEpisode(episodes, "first"), episodes[1]);
  assert.equal(nextEpisode(episodes, "second"), episodes[2]);
  assert.equal(nextEpisode(episodes, "third"), null);
  assert.equal(nextEpisode(episodes, "not-in-series"), null);
  assert.equal(nextEpisode([], "first"), null);
});

test("media times handle unknown metadata and videos longer than an hour", () => {
  for (const input of [NaN, Infinity, undefined, -10]) assert.equal(formatPlaybackTime(input), "00:00");
  assert.equal(formatPlaybackTime(1458.8), "24:18");
  assert.equal(formatPlaybackTime(3600), "1:00:00");
  assert.equal(formatPlaybackTime(7325), "2:02:05");
});
