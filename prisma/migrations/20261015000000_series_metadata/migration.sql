CREATE TABLE "series" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "subtitle" TEXT NOT NULL DEFAULT '',
  "description" TEXT NOT NULL DEFAULT '',
  "poster" TEXT NOT NULL DEFAULT '',
  "category" TEXT NOT NULL DEFAULT '',
  "cadence" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'ongoing',
  "featured" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "tags" TEXT NOT NULL DEFAULT '[]',
  "created_at" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL
);
ALTER TABLE "videos" ADD COLUMN "series_id" TEXT;
CREATE INDEX "series_sort_order_idx" ON "series"("sort_order");
CREATE INDEX "videos_series_id_idx" ON "videos"("series_id");

-- Materialize the former title-based grouping once. Runtime reads use IDs.
-- Copy each group's latest episode metadata without rewriting video payloads.
WITH legacy AS (
  SELECT id, payload,
    COALESCE(NULLIF(json_extract(payload, '$.seriesTitle'), ''),
      CASE WHEN json_type(payload, '$.series') = 'text' THEN NULLIF(json_extract(payload, '$.series'), '') END,
      json_extract(payload, '$.title'), id) AS name
  FROM videos
), ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY name ORDER BY json_extract(payload, '$.publishedAt') DESC, id) AS position,
    MIN(id) OVER (PARTITION BY name) AS first_id
  FROM legacy
)
INSERT INTO series (id, name, subtitle, description, poster, category, tags, created_at, updated_at)
SELECT 'legacy-series-' || first_id, name,
  COALESCE(json_extract(payload, '$.subtitle'), ''),
  COALESCE(json_extract(payload, '$.description'), ''),
  COALESCE(json_extract(payload, '$.poster'), ''),
  COALESCE(json_extract(payload, '$.category'), ''),
  CASE WHEN json_type(payload, '$.tags') = 'array' THEN json_extract(payload, '$.tags') ELSE '[]' END,
  COALESCE(json_extract(payload, '$.publishedAt'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  COALESCE(json_extract(payload, '$.publishedAt'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
FROM ranked WHERE position = 1;

UPDATE videos SET series_id = (
  SELECT series.id FROM series WHERE series.name = COALESCE(
    NULLIF(json_extract(videos.payload, '$.seriesTitle'), ''),
    CASE WHEN json_type(videos.payload, '$.series') = 'text' THEN NULLIF(json_extract(videos.payload, '$.series'), '') END,
    json_extract(videos.payload, '$.title'), videos.id)
);
