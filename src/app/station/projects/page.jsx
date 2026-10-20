import { stationPage } from "../../../lib/station.jsx";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function Page() {
  return stationPage("projects", "member");
}
