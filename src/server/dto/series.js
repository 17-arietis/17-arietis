export function seriesDto(row) {
  const { videos } = row;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    poster: row.poster,
    category: row.category,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: JSON.parse(row.tags),
    episodeCount: videos?.length || 0,
    latestPublishedAt:
      videos?.reduce((latest, video) => {
        const date = video.publishedAt.toISOString();
        return date > latest ? date : latest;
      }, "") || "",
  };
}
