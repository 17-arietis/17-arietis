import test from "node:test";
import assert from "node:assert/strict";
import { catalogueView } from "../src/lib/catalogue.js";

const series = [
  {
    id: "series-a",
    name: "旧名称",
    description: "旅行",
    category: "记录",
    tags: [],
  },
  {
    id: "series-b",
    name: "另一系列",
    description: "",
    category: "",
    tags: ["访谈"],
  },
];
const videos = [
  {
    id: "new",
    title: "Latest",
    episode: "EP.2",
    tags: ["1080P"],
    seriesId: "series-a",
  },
  {
    id: "middle",
    title: "Interview",
    episode: "EP.1",
    tags: [],
    seriesId: "series-b",
  },
  {
    id: "old",
    title: "First",
    episode: "EP.1",
    tags: [],
    seriesId: "series-a",
  },
  { id: "standalone", title: "独立视频", tags: [], seriesId: null },
];

test("series bookmarks accept legacy names and sorting preserves canonical IDs and search", () => {
  const view = catalogueView(videos, series, "videos", {
    series: "旧名称",
    order: "oldest",
    q: "EP.",
  });
  assert.equal(view.current.id, "series-a");
  assert.deepEqual(
    view.episodes.map((item) => item.id),
    ["old", "new"],
  );
  assert.equal(
    new URL(view.sortHref, "https://example.test").searchParams.get("series"),
    "series-a",
  );
  assert.equal(
    new URL(view.sortHref, "https://example.test").searchParams.get("q"),
    "EP.",
  );
  assert.equal(
    new URL(view.sortHref, "https://example.test").searchParams.has("order"),
    false,
  );
  assert.equal(videos[0].id, "new");
});

test("search matches series metadata and video tags; unknown series cannot show unrelated videos", () => {
  assert.deepEqual(
    catalogueView(videos, series, "videos", { q: "1080p" }).groups.map(
      (item) => item.id,
    ),
    ["series-a"],
  );
  assert.deepEqual(
    catalogueView(videos, series, "videos", { q: "访谈" }).groups.map(
      (item) => item.id,
    ),
    ["series-b"],
  );
  assert.deepEqual(
    catalogueView(videos, series, "videos", { series: "missing" }).episodes,
    [],
  );
  assert.equal(
    catalogueView(videos, series, "videos", { q: ["独立", "ignored"] })
      .episodes[0].id,
    "standalone",
  );
});

test("overview limits displayed episodes while the series page retains the full result", () => {
  const many = Array.from({ length: 9 }, (_, id) => ({
    id,
    title: "Video " + id,
    tags: [],
  }));
  assert.equal(catalogueView(many, [], "overview").episodes.length, 6);
  assert.equal(catalogueView(many, [], "videos").episodes.length, 9);
});
