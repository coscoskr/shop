import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map(); let txCount = 0;
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { txCount++; return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: {} }; },
  async commit(ops) { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
    if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
    else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
    else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } },
}); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// 以模組方式(嚴格模式)直接種入初始資料
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, []])), kv: KV, props: {}, fetchMap: {} });
  Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); code.INTERNAL.saveAdmin_('admin', '管理員', 'Passw0rd!', true);
  for (const o of rt.collectOps()) { const n = tname(o.table), t = TABLES[n]; const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; DB[n].push(r); } }
let call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
// 2026-12-03 起關閉遊客下單:測試裡沒帶 token 的下單,改用以電話區分的 LINE 會員下單(各電話是不同客人)
{ const call0 = call; call = async (fn, ...args) => { const o = args[0];
  if (fn === 'placeOrder' && o && !o.token && o.phone) { const lid = 'U' + o.phone, tk = 'Lt' + o.phone;
    if (!DB['登入階段'].some(x => x.line_id === lid)) DB['登入階段'].push({ hash: code.INTERNAL.sha_(tk), line_id: lid, expires: '2099-01-01 00:00:00' });
    if (!DB['會員'].some(x => x.line_id === lid)) DB['會員'].push({ line_id: lid, nickname: o.name || '客', level: '一般會員', friend: 'Y' });
    args[0] = { ...o, token: tk }; }
  return call0(fn, ...args); }; }

DB['商品'].push({ id: 'P9', name: '聖誕盲包', categories: '', sale_type: '現貨', price: 990, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['設定'].push({ key: '限購 P9', value: '1' });
// 會員登入:電話+訂單編號 → 取得 token
DB['商品'].push({ id: 'P9', name: '測試品', categories: '', sale_type: '現貨', price: 100, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['會員'].push({ line_id: 'Uabc12345', nickname: '小美', level: '一般會員', friend: 'Y', pay_limit: 'Y' });
let r = await call('placeOrder', { email: 'a@b.co', name: '王小明', phone: '0912345678', items: [{ id: 'P9', qty: 1 }] }); ok(r.ok, 'order ' + (r.error || ''));
// 模擬關閉前留下的遊客訂單:拿掉 LINE ID
DB['訂單'].forEach(o => { if (o.line_id === 'U0912345678') o.line_id = ''; }); DB['會員'] = DB['會員'].filter(m => m.line_id !== 'U0912345678'); DB['登入階段'] = DB['登入階段'].filter(m => m.line_id !== 'U0912345678');
r = await call('memberLogin', '0912345678', r.result.orderId); const mt = r.result.token || r.result.t || r.result.mt; ok(!!mt, 'login token ' + JSON.stringify(r.result).slice(0, 80));
r = await call('memberChat', mt); ok(r.ok && r.result.msgs.length === 0, 'empty chat');
r = await call('memberChatSend', mt, '請問什麼時候到貨?'); ok(r.ok && r.result.msgs.length === 1 && r.result.msgs[0].mine, 'customer sent ' + (r.error || ''));
r = await call('adminLogin', 'admin', 'Passw0rd!'); const T = r.result.token || r.result.t; ok(!!T, 'admin login');
r = await call('adminChats', T); ok(r.ok && r.result.unread === 1 && r.result.convs[0].name === '王小明', 'admin sees unread ' + JSON.stringify(r.result || r.error).slice(0, 200));
const k = r.result.convs[0].k;
r = await call('adminChatGet', T, k); ok(r.ok && r.result.unread === 0 && r.result.cur.msgs.length === 1, 'admin opened → read');
r = await call('adminChatSend', T, k, '預計下週到貨喔'); ok(r.ok && r.result.cur.msgs.length === 2 && !r.result.cur.msgs[1].mine, 'admin replied ' + (r.error || ''));
r = await call('memberOrders', mt); ok(r.ok && r.result.chat === 1, 'member unread 1: ' + (r.result && r.result.chat));
r = await call('memberChat', mt); ok(r.ok && r.result.msgs.length === 2, 'member sees reply');
r = await call('memberOrders', mt); ok(r.ok && r.result.chat === 0, 'member unread cleared');
r = await call('adminChatGet', T, k); ok(r.result.cur.msgs[1].seen, 'admin sees 客人已讀');
r = await call('memberChatSend', mt, ''); ok(!r.ok, 'empty blocked');
// 後台主動開新對話
r = await call('adminChatFind', T, '小美'); ok(r.ok && r.result[0] && r.result[0].k === 'Uabc12345', 'find member ' + JSON.stringify(r.result));
r = await call('adminChatGet', T, 'Uabc12345'); ok(r.ok && r.result.cur.name === '小美' && r.result.cur.msgs.length === 0, 'open empty conv');
r = await call('adminChatSend', T, 'Uabc12345', '你好,你的商品到貨囉'); ok(r.ok && r.result.cur.msgs.length === 1, 'admin starts conv ' + (r.error || ''));
r = await call('adminChats', T); ok(r.result.convs.some(c => c.k === 'Uabc12345' && c.name === '小美'), 'new conv listed with name');
r = await call('adminChatFind', T, '0912345678'); ok(r.ok && r.result.some(x => x.k === 'P0912345678'), 'find by phone');
r = await call('adminChatSend', T, 'Unotexist', 'hi'); ok(!r.ok, 'unknown customer blocked');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
