export function videoDto(row) {
  return {
    id: row.id,
    title: row.title,
    episode: row.episode,
    duration: row.duration,
    poster: row.poster,
    externalUrl: row.externalUrl,
    seriesId: row.seriesId,
    tags: JSON.parse(row.tags),
    publishedAt: row.publishedAt.toISOString(),
    hasLocalSource: Boolean(row.objectKey),
  };
}

export function adminVideoDto(row) {
  return {
    ...videoDto(row),
    objectKey: row.objectKey,
    subtitleKey: row.subtitleKey,
  };
}
