const first = (value) => (Array.isArray(value) ? value[0] || "" : value || "");

export const seriesHref = (id) => "/station/series/" + encodeURIComponent(id);

// Prepare the display data at the route boundary, including legacy series links.
export function catalogueView(videos, series, section, params = {}) {
  const query = first(params.q);
  const overview = section === "overview";
  const selected = overview ? "" : first(params.series);
  const oldest = !overview && first(params.order) === "oldest";
  const term = query.trim().toLocaleLowerCase();
  const matches = (video) =>
    [video.title, video.episode, ...(video.tags || [])]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(term);
  const matchedSeriesIds = new Set(
    videos.filter(matches).map((video) => video.seriesId),
  );
  const groups = series.filter(
    (item) =>
      !term ||
      [item.name, item.description, item.category, ...item.tags]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term) ||
      matchedSeriesIds.has(item.id),
  );
  const current = selected
    ? series.find((item) => item.id === selected || item.name === selected) ||
      null
    : null;
  const episodes = videos.filter(
    (video) => (!selected || video.seriesId === current?.id) && matches(video),
  );
  if (oldest) episodes.reverse();
  const sortParams = new URLSearchParams();
  if (query) sortParams.set("q", query);
  if (!oldest) sortParams.set("order", "oldest");
  return {
    query,
    selected,
    oldest,
    term,
    groups,
    current,
    overview,
    feature: series[0] || null,
    episodes: overview ? episodes.slice(0, 6) : episodes,
    sortHref: `${selected ? seriesHref(current?.id || selected) : "/station/series"}${sortParams.size ? `?${sortParams}` : ""}`,
  };
}
