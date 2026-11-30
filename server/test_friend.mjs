// 官方 LINE 好友狀態:登入時用 Messaging API 查(官方帳號沒認證、沒連結 LINE 登入 Channel 也能用);查不到不能把好友誤改成 N
import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map();
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const apply = (ops) => { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
  if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
  else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
  else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } };
const load = () => { const td = {}; for (const n in TABLES) td[n] = DB[n].map(r => ({ ...r })); return td; };
const PROPS = { LINE_MSG_TOKEN: 'msgtok', LINE_LOGIN_SECRET: 'x', LINE_LOGIN_ID: '123' };
const fakeDb = { async withTx(fn) { return fn({ async loadAll() { return { tableData: load(), kv: KV, props: PROPS }; }, async commit(ops) { apply(ops); } }); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
{ const rt = createRuntime({ H: code.H, tableData: load(), kv: KV, props: PROPS, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); apply(rt.collectOps()); }
const UID = 'U' + 'a'.repeat(32);
let PROFILE = 200, FRIENDAPI = 400;
globalThis.fetch = async (url) => {
  url = String(url);
  const res = (status, body) => ({ ok: status === 200, status, text: async () => JSON.stringify(body), json: async () => body });
  if (url.includes('/oauth2/v2.1/verify')) return res(200, { sub: UID, name: '小美', picture: '' });
  if (url.includes('/v2/bot/profile/')) return PROFILE === 200 ? res(200, { userId: UID, displayName: '小美' }) : res(PROFILE, { message: 'Not found' });
  if (url.includes('/friendship/v1/status')) return FRIENDAPI === 200 ? res(200, { friendFlag: true }) : res(FRIENDAPI, { error: 'invalid_request', error_description: 'no linked bot' });
  return res(200, {});
};
const call = async (fn, args) => (await execute({ fn, args, db: fakeDb, env: { props: {} } })).body;
const mem = () => DB['會員'].find(r => r.line_id === UID);

// 1) 已是好友(Webhook 記成 Y),friendship API 失敗(沒連結)但官方帳號查得到 → 維持 Y,不記封鎖
DB['會員'].push({ line_id: UID, nickname: '小美', avatar: '', level: '一般會員', joined_at: '', last_login: '', friend: 'Y', note: '', blocked_at: '' });
let r = await call('lineLiff', ['idtok', 'acctok']);
ok(r.ok && mem().friend === 'Y' && !mem().blocked_at, '登入:friendship API 失敗、官方帳號查得到 → 維持好友 ' + JSON.stringify(mem()));
const tk = r.result.token;
// 2) 官方帳號查不到(404)→ N 並記封鎖時間
PROFILE = 404; r = await call('lineLiff', ['idtok', 'acctok']);
ok(mem().friend === 'N' && !!mem().blocked_at, '登入:官方帳號 404 → 沒加好友/封鎖');
// 3) 查詢本身失敗(500)、friendship 也失敗 → 不改
DB['會員'].find(r => r.line_id === UID).friend = 'Y'; DB['會員'].find(r => r.line_id === UID).blocked_at = '';
PROFILE = 500; r = await call('lineLiff', ['idtok', 'acctok']);
ok(mem().friend === 'Y' && !mem().blocked_at, '登入:查不到結果 → 不動原本的好友狀態');
// 4) 有連結時 friendship API 也能當備用
PROFILE = 500; FRIENDAPI = 200; DB['會員'].find(r => r.line_id === UID).friend = 'N';
r = await call('lineLiff', ['idtok', 'acctok']); FRIENDAPI = 400;
ok(mem().friend === 'Y', '官方帳號查詢失敗時用 friendship API 備用');
// 5) memberFriend:原本 N,加好友後按「我已加入」→ Y、清掉封鎖時間
Object.assign(DB['會員'].find(r => r.line_id === UID), { friend: 'N', blocked_at: '2026-11-01 10:00:00' });
PROFILE = 200; r = await call('memberFriend', [tk]);
ok(r.ok && r.result.friend === true && mem().friend === 'Y' && !mem().blocked_at, 'memberFriend:加好友後重新查 → Y ' + JSON.stringify(r));
PROFILE = 404; r = await call('memberFriend', [tk]);
ok(r.ok && r.result.friend === false && r.result.checked === true && mem().friend === 'N', 'memberFriend:沒加 → N');
PROFILE = 500; DB['會員'].find(r => r.line_id === UID).friend = 'Y'; r = await call('memberFriend', [tk]);
ok(r.ok && r.result.friend === true && r.result.checked === false, 'memberFriend:查不到 → 不改,checked=false');
r = await call('memberFriend', ['Lbadtoken']);
ok(!r.ok, 'memberFriend:沒登入要擋');
// 6) 推播給記錄為沒加好友的客人 → 回報失敗
{ DB['會員'].find(r => r.line_id === UID).friend = 'N';
  const rt = createRuntime({ H: code.H, tableData: load(), kv: KV, props: PROPS, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  ok(code.INTERNAL.pushLine_(UID, 'hi') === false && rt.fetchQueue.length === 1, '推播給沒加好友的客人:照送但回報失敗');
  ok(code.INTERNAL.pushLine_('U' + 'b'.repeat(32), 'hi') === true, '推播給不在會員清單的人(店員)照常成功'); }
// 7) 登入網址改成 aggressive
{ const rt = createRuntime({ H: code.H, tableData: load(), kv: KV, props: PROPS, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  ok(/bot_prompt=aggressive/.test(code.API.lineStart()), 'LINE 登入網址 bot_prompt=aggressive'); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
