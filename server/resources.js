import { getPrisma } from './db.js';
import { cleanUser, fail, requireRole } from './auth.js';

export function field(body, name, max = 200, required = true) {
  const value = body?.[name];
  if (value == null && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > max) throw fail(400, `${name} 格式不正确`);
  return value.trim();
}
export function emailField(body) {
  const email = field(body, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, '请输入有效邮箱');
  return email;
}
export async function listVideos(user) {
  requireRole(user, 'user');
  const rows = await getPrisma().video.findMany();
  return rows.map(row => {
    const { objectKey, subtitleKey, ...video } = JSON.parse(row.payload);
    return user.role === 'admin' ? { ...video, objectKey, subtitleKey } : video;
  }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}
export async function listProjects(user) {
  requireRole(user, 'member');
  return (await getPrisma().project.findMany()).map(row => JSON.parse(row.payload));
}
export async function listUsers(user) {
  requireRole(user, 'admin');
  return (await getPrisma().user.findMany({ select: { id: true, email: true, name: true, role: true } })).map(cleanUser);
}
export async function getObjectUrl(key) {
  if (!process.env.R2_ACCOUNT_ID || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY || !process.env.R2_BUCKET) throw fail(503, '尚未配置 R2 存储');
  const [{ S3Client, GetObjectCommand }, { getSignedUrl }] = await Promise.all([import('@aws-sdk/client-s3'), import('@aws-sdk/s3-request-presigner')]);
  const client = new S3Client({ region: 'auto', forcePathStyle: true, endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
  return getSignedUrl(client, new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }), { expiresIn: 14400 });
}
export function videoFields(body, existing = {}) {
  const video = { ...existing };
  for (const key of ['title', 'description', 'category', 'year', 'duration', 'objectKey', 'subtitleKey', 'poster']) if (body[key] !== undefined) video[key] = field(body, key, key === 'description' ? 3000 : 500, key === 'title');
  if (!video.title) throw fail(400, '请填写标题');
  if (video.poster && !/^(\/posters\/[\w.-]+\.svg|https:\/\/[^\s]+)$/.test(video.poster)) throw fail(400, '封面须为 HTTPS 地址或内置海报');
  return { ...video, tags: video.tags || [], publishedAt: video.publishedAt || new Date().toISOString(), category: video.category || '其他', description: video.description || '', poster: video.poster || '/posters/stars.svg' };
}
export function projectFields(body, existing = {}) {
  const project = { ...existing };
  for (const key of ['title', 'episode', 'description', 'status']) if (body[key] !== undefined) project[key] = field(body, key, key === 'description' ? 3000 : 200, key === 'title');
  if (body.progress !== undefined) {
    if (!Number.isFinite(body.progress) || body.progress < 0 || body.progress > 100) throw fail(400, '进度必须在 0–100 之间');
    project.progress = body.progress;
  }
  if (!project.title) throw fail(400, '请填写项目名称');
  project.status ||= 'translating';
  if (!['translating', 'timing', 'reviewing', 'completed'].includes(project.status)) throw fail(400, '项目状态无效');
  if (body.stages !== undefined) {
    if (!Array.isArray(body.stages) || body.stages.length > 10 || body.stages.some(stage => !stage || typeof stage.name !== 'string' || stage.name.length > 40 || !Number.isFinite(stage.progress) || stage.progress < 0 || stage.progress > 100)) throw fail(400, '阶段进度格式无效');
    project.stages = body.stages.map(({ name, progress }) => ({ name, progress }));
  }
  return { ...project, progress: project.progress || 0, members: project.members || [], stages: project.stages || [], updatedAt: new Date().toISOString() };
}
