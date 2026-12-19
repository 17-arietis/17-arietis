import { getPrisma } from "../db/client.js";

export async function canEditVideo(user, video) {
  if (user?.role === "admin") return true;
  if (user?.role !== "member" || !video.objectKey) return false;
  return !!(await getPrisma().taskFile.findFirst({
    where: {
      storageKey: video.objectKey,
      task: { stage: "encoding", userId: user.id },
    },
    select: { id: true },
  }));
}
