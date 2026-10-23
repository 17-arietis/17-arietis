import "server-only";
import { getPrisma } from "../../server/db.js";
import { hasRole, requireRole } from "../../server/auth.js";
import { projectDto, projectInclude } from "../../server/resources.js";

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

export async function projectPreview(user) {
  if (!hasRole(user, "member")) return [];
  return (
    await getPrisma().project.findMany({
      where: { status: "in_progress" },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 2,
      include: projectInclude,
    })
  ).map(projectDto);
}
