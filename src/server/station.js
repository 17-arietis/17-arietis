import { getPrisma } from "./db/client.js";
import { hasRole, requireRole } from "../lib/roles.js";

export async function stationSummary(user) {
  requireRole(user, "user");
  const db = getPrisma();
  const [seriesCount, activeProjectCount] = await Promise.all([
    db.series.count(),
    hasRole(user, "member")
      ? db.project.count({ where: { status: "in_progress" } })
      : 0,
  ]);
  return { seriesCount, activeProjectCount };
}
