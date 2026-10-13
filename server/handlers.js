import {randomUUID,randomInt} from 'node:crypto';
import {query,production} from './db.js';
import {hash,token,passwordHash,passwordMatches,gateToken,validGate} from './security.js';
import {cleanUser,cookie,createSession,fail,limit,roles} from './auth.js';
import {emailField,field,getObjectUrl,listProjects,listUsers,listVideos,projectFields,videoFields} from './resources.js';
import {seedDemo} from './seed.js';

export const health=async()=>({data:{ok:true,development:!production}});
export const me=async({user})=>({data:{user,development:!production}});
export async function unlock({body,address}) {
  await limit(`gate:${address}`,30);
  if (body.starId!=='17-ari') throw fail(400,'还未找到正确的坐标');
  return {data:{unlocked:true},cookies:[cookie('arietis_gate',gateToken(),1800)]};
}
export async function register({body,cookies,address}) {
  if (!validGate(cookies.arietis_gate)) throw fail(403,'请先在星空中找到入口');
  const email=emailField(body), name=field(body,'name',40), password=field(body,'password',128);
  if (password.length<10) throw fail(400,'密码至少需要 10 个字符');
  await limit(`register-ip:${address}`,10);
  await limit(`register:${email}`,3,600000);
  if ((await query('SELECT id FROM users WHERE email=$1',[email])).length) throw fail(409,'邮箱已注册，请直接登录');
  const code=String(randomInt(100000,1000000)), id=randomUUID();
  const payload=JSON.stringify({name,password:await passwordHash(password)});
  await query('INSERT INTO challenges (id,email,code,payload,expires) VALUES ($1,$2,$3,$4,$5)',[id,email,hash(code),payload,Date.now()+600000]);
  try {
    if (process.env.RESEND_API_KEY) {
      if (!process.env.MAIL_FROM) throw new Error('MAIL_FROM missing');
      const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:process.env.MAIL_FROM,to:[email],subject:'17 Arietis · 邮箱验证',text:`你的验证码是 ${code}，10 分钟内有效。若非本人操作，请忽略本邮件。`})});
      if (!response.ok) throw new Error('Mail provider rejected');
    } else if (production) throw new Error('Mail not configured');
  } catch {
    await query('DELETE FROM challenges WHERE id=$1',[id]);
    throw fail(503,'邮件发送失败，请检查邮件服务配置后重试');
  }
  return {data:{challengeId:id,...(!production && !process.env.RESEND_API_KEY ? {developmentCode:code} : {}),message:'验证码已发送，10 分钟内有效'}};
}
export async function verify({body,address}) {
  await limit(`verify:${address}`,30);
  const id=field(body,'challengeId',100), code=field(body,'code',6);
  const [challenge]=await query('UPDATE challenges SET attempts=attempts+1 WHERE id=$1 AND expires>$2 AND attempts<5 RETURNING *',[id,Date.now()]);
  if (!challenge || hash(code)!==challenge.code) throw fail(400,'验证码无效、过期或尝试次数过多');
  const [claimed]=await query('DELETE FROM challenges WHERE id=$1 RETURNING id',[id]);
  if (!claimed) throw fail(400,'此验证码已使用');
  const saved=JSON.parse(challenge.payload);
  const user={id:randomUUID(),email:challenge.email,name:saved.name,role:challenge.email===process.env.ADMIN_EMAIL?.trim().toLowerCase() ? 'admin' : 'user'};
  const created=await query('INSERT INTO users (id,email,name,password,role,created_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(email) DO NOTHING RETURNING id',[user.id,user.email,user.name,saved.password,user.role,Date.now()]);
  if (!created.length) throw fail(409,'邮箱已注册，请登录');
  const session=await createSession(user);
  return {data:{user:session.user},cookies:[cookie('arietis_gate','',0),session.cookie]};
}
export async function login({body,address}) {
  const email=emailField(body), password=field(body,'password',128);
  await limit(`login-ip:${address}`,30);
  await limit(`login:${email}`,10);
  const [user]=await query('SELECT * FROM users WHERE email=$1',[email]);
  if (!user || !await passwordMatches(password,user.password)) throw fail(401,'邮箱或密码不正确');
  if (user.role==='guest') throw fail(403,'此账号暂无站内访问权限');
  const session=await createSession(user);
  return {data:{user:session.user},cookies:[session.cookie]};
}
export async function logout({cookies}) {
  if (cookies.arietis_session) await query('DELETE FROM sessions WHERE token=$1',[hash(cookies.arietis_session)]);
  return {data:{ok:true},cookies:[cookie('arietis_session','',0)]};
}
export async function demo({body}) {
  if (production) throw fail(404,'接口不存在');
  const role=roles.includes(body.role) && body.role!=='guest' ? body.role : 'user';
  await seedDemo();
  const id=`demo-${role}`;
  await query('INSERT INTO users (id,email,name,password,role,created_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING',[id,`${role}@example.invalid`,{user:'观星旅人',member:'字幕组成员',admin:'观测站管理员'}[role],await passwordHash(token()),role,Date.now()]);
  const [user]=await query('SELECT * FROM users WHERE id=$1',[id]);
  const session=await createSession(user);
  return {data:{user:session.user},cookies:[session.cookie]};
}
export const videos=async({user})=>({data:{videos:await listVideos(user)}});
export async function play({params}) {
  const [row]=await query('SELECT payload FROM videos WHERE id=$1',[params.id]);
  if (!row) throw fail(404,'作品不存在');
  const video=JSON.parse(row.payload);
  if (!video.objectKey) throw fail(409,'此作品尚未配置 R2 视频文件，请由管理员绑定文件');
  const [url,subtitleUrl]=await Promise.all([getObjectUrl(video.objectKey),video.subtitleKey ? getObjectUrl(video.subtitleKey) : null]);
  return {data:{url,subtitleUrl,expiresIn:14400}};
}
export async function createVideo({body}) {
  const video={...videoFields(body),id:randomUUID()};
  await query('INSERT INTO videos (id,payload) VALUES ($1,$2)',[video.id,JSON.stringify(video)]);
  return {status:201,data:{video}};
}
export async function updateVideo({body,params}) {
  const [row]=await query('SELECT payload FROM videos WHERE id=$1',[params.id]);
  if (!row) throw fail(404,'作品不存在');
  const video=videoFields(body,JSON.parse(row.payload));
  await query('UPDATE videos SET payload=$1 WHERE id=$2',[JSON.stringify(video),params.id]);
  return {data:{video}};
}
export const projects=async({user})=>({data:{projects:await listProjects(user)}});
export async function createProject({body}) {
  const project={...projectFields(body),id:randomUUID()};
  await query('INSERT INTO projects (id,payload) VALUES ($1,$2)',[project.id,JSON.stringify(project)]);
  return {status:201,data:{project}};
}
export async function updateProject({body,params}) {
  const [row]=await query('SELECT payload FROM projects WHERE id=$1',[params.id]);
  if (!row) throw fail(404,'项目不存在');
  const project=projectFields(body,JSON.parse(row.payload));
  await query('UPDATE projects SET payload=$1 WHERE id=$2',[JSON.stringify(project),params.id]);
  return {data:{project}};
}
export const users=async({user})=>({data:{users:await listUsers(user)}});
export async function updateUser({body,params,user}) {
  const role=body.role;
  if (!roles.includes(role)) throw fail(400,'角色无效');
  if (params.id===user.id) throw fail(400,'不能修改自己的权限，避免失去管理入口');
  const [updated]=await query('UPDATE users SET role=$1 WHERE id=$2 RETURNING *',[role,params.id]);
  if (!updated) throw fail(404,'用户不存在');
  await query('DELETE FROM sessions WHERE user_id=$1',[updated.id]);
  return {data:{user:cleanUser(updated)}};
}
