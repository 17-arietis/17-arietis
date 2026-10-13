import { getPrisma } from './db.js';
export async function seedDemo() {
  const videos = [
    { id: 'demo-1', title: '群星之间', subtitle: 'BETWEEN THE STARS', description: '示例作品：一封写给遥远宇宙的信。连接你的 R2 视频后，这里将成为字幕组的成片档案。', category: '纪录片', year: '2026', duration: '24:08', poster: '/posters/stars.svg', tags: ['简日双语', '1080P'], publishedAt: '2026-10-10', objectKey: '' },
    { id: 'demo-2', title: '海风来信', subtitle: 'LETTERS FROM THE SEA', description: '示例作品 · 关于海边小镇与夏日的记忆。', category: '动画', year: '2026', duration: '23:40', poster: '/posters/sea.svg', tags: ['简日双语', '1080P'], publishedAt: '2026-10-08', objectKey: '' },
    { id: 'demo-3', title: '夜行电台', subtitle: 'MIDNIGHT FREQUENCY', description: '示例作品 · 留给每个未眠之人的声音。', category: '访谈', year: '2026', duration: '46:12', poster: '/posters/radio.svg', tags: ['简体中文', 'WEB'], publishedAt: '2026-10-06', objectKey: '' },
    { id: 'demo-4', title: '微光纪事', subtitle: 'A TRACE OF LIGHT', description: '示例作品 · 把平凡时刻留在光里。', category: '特辑', year: '2026', duration: '18:32', poster: '/posters/light.svg', tags: ['简日双语', '1080P'], publishedAt: '2026-10-01', objectKey: '' }
  ];
  for (const v of videos) await getPrisma().video.upsert({ where: { id: v.id }, create: { id: v.id, payload: JSON.stringify(v) }, update: {} });
  const projects = [['星之旅人', 'EP. 04', 'translating', 36], ['海风来信', 'EP. 12', 'timing', 65], ['夜行电台', 'VOL. 08', 'reviewing', 88], ['群星之间', '特别篇', 'completed', 100]];
  for (const [i, [title, episode, status, progress]] of projects.entries()) { const p = { id: `project-${i}`, title, episode, status, progress, description: '本地演示项目，可编辑进度。', updatedAt: new Date().toISOString(), members: ['翻译', '时轴', '校对'], stages: [{ name: '翻译', progress: Math.min(100, progress * 2) }, { name: '时轴', progress: Math.min(100, Math.max(0, progress * 2 - 50)) }, { name: '校对', progress: Math.max(0, progress * 2 - 100) }] }; await getPrisma().project.upsert({ where: { id: p.id }, create: { id: p.id, payload: JSON.stringify(p) }, update: {} }); }
}
