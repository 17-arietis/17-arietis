import Link from "next/link";

export default function SeriesNotFound() {
  return (
    <main className="station-root">
      <div className="empty-state">
        <h1>还没有这个系列</h1>
        <p>可以返回系列列表，看看其他作品。</p>
        <Link href="/station/series" prefetch={false}>返回全部系列 →</Link>
      </div>
    </main>
  );
}
