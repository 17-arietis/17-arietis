import fs from 'node:fs';
import path from 'node:path';
const production = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
// Next.js reloads server modules during development. Reuse the pool/SQLite handle.
const stateKey=Symbol.for('17-arietis.database');
const state=globalThis[stateKey] ||= {connection:null,ready:null};
export async function query(text, args = []) {
  if (!state.connection) {
    if (process.env.DATABASE_URL) {
      const {default:postgres} = await import('postgres');
      state.connection = postgres(process.env.DATABASE_URL, {max:3, idle_timeout:20, prepare:false});
    } else {
      if (production) throw new Error('DATABASE_URL is required');
      const {DatabaseSync} = await import('node:sqlite');
      const filename = process.env.LOCAL_DB || '.local/arietis.sqlite';
      fs.mkdirSync(path.dirname(filename), {recursive:true});
      state.connection = new DatabaseSync(filename);
      state.connection.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    }
  }
  if (typeof state.connection === 'function') return state.connection.unsafe(text,args);
  const ordered = [];
  const sql = text.replace(/\$(\d+)/g,(_,n)=>{ordered.push(args[Number(n)-1]);return '?';});
  return state.connection.prepare(sql).all(...ordered);
}
export function initialize() {
  return state.ready ||= (async()=>{
    for (const sql of [
      'CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL, created_at BIGINT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires BIGINT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, email TEXT NOT NULL, code TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires BIGINT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, payload TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, payload TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL)'
    ]) await query(sql);
  })().catch(e=>{state.ready=null;throw e;});
}
export async function closeDatabase() {
  if (typeof state.connection==='function') await state.connection.end();
  else state.connection?.close();
  state.connection=null;
  state.ready=null;
}
export { production };
