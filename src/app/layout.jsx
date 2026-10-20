import "../style.css";

export const metadata = {
  title: "17 Arietis · 星间观测站",
  description: "在群星之间，寻找属于你的坐标。",
  icons: {
    icon: { url: "/favicon.svg?v=2", type: "image/svg+xml", sizes: "any" },
  },
  robots: { index: false, follow: false },
};
export const viewport = { themeColor: "#070c13" };
export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
