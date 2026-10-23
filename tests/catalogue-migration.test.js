import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";

test("series migration preserves payloads, groups legacy episodes and copies the latest stored metadata", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "arietis-migration-"));
  const db = createClient({
    url: pathToFileURL(path.join(folder, "test.sqlite")).href,
  });
  try {
    await db.executeMultiple(
      await readFile(
        new URL(
          "../prisma/migrations/20261013000000_init/migration.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const videos = [
      {
        id: "one",
        title: "第1期",
        seriesTitle: "每周广播",
        poster: "https://example.invalid/old.jpg",
        publishedAt: "2026-10-01",
        objectKey: "one.mp4",
      },
      {
        id: "two",
        title: "第2期",
        seriesTitle: "每周广播",
        poster: "https://example.invalid/new.jpg",
        publishedAt: "2026-10-15",
        tags: ["简中"],
        objectKey: "two.mp4",
      },
      { id: "three", title: "独立视频", publishedAt: "2026-09-01" },
    ];
    for (const video of videos)
      await db.execute({
        sql: "INSERT INTO videos (id,payload) VALUES (?,?)",
        args: [video.id, JSON.stringify(video)],
      });
    await db.executeMultiple(
      await readFile(
        new URL(
          "../prisma/migrations/20261015000000_series_metadata/migration.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    const rows = (await db.execute("SELECT * FROM videos ORDER BY id")).rows;
    assert.equal(rows.length, 3);
    for (const row of rows)
      assert.equal(
        row.payload,
        JSON.stringify(videos.find((video) => video.id === row.id)),
      );
    assert.equal(
      rows.find((row) => row.id === "one").series_id,
      rows.find((row) => row.id === "two").series_id,
    );
    const groups = (await db.execute("SELECT * FROM series")).rows;
    assert.equal(groups.length, 2);
    const radio = groups.find((row) => row.name === "每周广播");
    assert.equal(radio.poster, "https://example.invalid/new.jpg");
    assert.equal(radio.tags, '["简中"]');
    assert.equal(radio.updated_at, "2026-10-15");
  } finally {
    db.close();
    await rm(folder, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
});
