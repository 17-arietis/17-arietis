import { getPrisma } from "./db.js";
export async function seedDemo(user) {
  const db = getPrisma();
  const videos = [
    {
      id: "demo-1",
      title: "群星之间",
      duration: "24:08",
      poster: "/posters/stars.svg",
      tags: ["简日双语", "1080P"],
      publishedAt: "2026-10-10",
    },
    {
      id: "demo-2",
      title: "海风来信",
      duration: "23:40",
      poster: "/posters/sea.svg",
      tags: ["简日双语", "1080P"],
      publishedAt: "2026-10-08",
    },
    {
      id: "demo-3",
      title: "夜行电台",
      duration: "46:12",
      poster: "/posters/radio.svg",
      tags: ["简体中文", "WEB"],
      publishedAt: "2026-10-06",
    },
    {
      id: "demo-4",
      title: "微光纪事",
      duration: "18:32",
      poster: "/posters/light.svg",
      tags: ["简日双语", "1080P"],
      publishedAt: "2026-10-01",
    },
  ];
  for (const video of videos) {
    const seriesId = `legacy-series-${video.id}`,
      date = new Date(video.publishedAt);
    await db.series.upsert({
      where: { id: seriesId },
      create: {
        id: seriesId,
        name: video.title,
        poster: video.poster,
        tags: JSON.stringify(video.tags),
        description: "示例系列",
        createdAt: date.toISOString(),
        updatedAt: date.toISOString(),
      },
      update: {},
    });
    await db.video.upsert({
      where: { id: video.id },
      create: {
        ...video,
        tags: JSON.stringify(video.tags),
        publishedAt: date,
        seriesId,
      },
      update: {},
    });
  }
  if (!(await db.project.count())) {
    const names = [
      "星之旅人 · EP.04",
      "海风来信 · EP.12",
      "夜行电台 · VOL.08",
      "群星之间 · 特别篇",
    ];
    for (const [index, title] of names.entries()) {
      const project = await db.project.create({
        data: {
          title,
          description: "本地演示项目",
          status: index === 3 ? "completed" : "in_progress",
          createdBy: user.id,
          tasks: {
            create: ["translation", "timing", "proofreading", "encoding"].map(
              (stage, ordinal) => ({
                stage,
                status:
                  index === 3 || ordinal < index
                    ? "done"
                    : ordinal === index
                      ? "in_progress"
                      : "pending",
              }),
            ),
          },
        },
        include: { tasks: { orderBy: { id: "asc" } } },
      });
      for (let i = 1; i < project.tasks.length; i++)
        await db.taskDependency.create({
          data: {
            taskId: project.tasks[i].id,
            dependsOnTaskId: project.tasks[i - 1].id,
          },
        });
    }
  }
}
