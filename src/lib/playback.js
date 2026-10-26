export function formatPlaybackTime(value) {
  const seconds = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [hours || null, String(minutes).padStart(2, "0"), String(seconds % 60).padStart(2, "0")]
    .filter((part) => part !== null).join(":");
}

export function nextEpisode(episodes, currentId) {
  const index = episodes.findIndex((episode) => episode.id === currentId);
  return index < 0 ? null : episodes[index + 1] || null;
}
