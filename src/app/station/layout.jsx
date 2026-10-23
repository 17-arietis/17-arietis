import { AntdRegistry } from "@ant-design/nextjs-registry";

export const metadata = {
  title: "划水观测站 · 17-arietis",
  description: "用爱发电，慢慢更新。",
};
export const viewport = { themeColor: "#f7f9f6", colorScheme: "light" };

export default function StationLayout({ children }) {
  return <AntdRegistry>{children}</AntdRegistry>;
}
