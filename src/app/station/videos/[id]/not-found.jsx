import Link from "next/link";

export default function VideoNotFound() {
  return (
    <main className="station-root">
      <div className="empty-state">
        <h1>这期视频暂未找到</h1>
        <p>视频可能已移除，可以返回系列继续浏览。</p>
        <Link href="/station/series" prefetch={false}>返回全部系列 →</Link>
      </div>
    </main>
  );
}
