import Link from "next/link";
export default function NotFound() {
  return (
    <div className="initial-loading">
      <img src="/logo.svg" alt="" />
      <p>这片坐标还未被收录。</p>
      <Link href="/">返回星空 ↗</Link>
    </div>
  );
}
