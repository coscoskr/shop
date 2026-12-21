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
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;
const base = { price: 350, type: '預購', arrival: '下單後3週', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 235, taxIncl: true, source: '', newBrand: 'HT', unlimited: true, stock: '', specs: [] };
await call('adminSaveProduct', tk, { ...base, name: '除濕包' });
const id = DB['商品'].find(p => p.name === '除濕包').id;
const pad = n => String(n).padStart(2, '0');
const fmt = d => { const t = new Date(d.getTime() + 8 * 3600e3); return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate()) + ' ' + pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()); };
const future = fmt(new Date(Date.now() + 3600e3)), past = fmt(new Date(Date.now() - 60e3));
r = await call('adminSaveActivity', tk, { name: '限時', from: '', to: future, scope: '商品', val: id, lv: '', type: '折數', num: 88.6, min: '', when: '', days: '', on: true });
ok(r.ok, 'save act ' + (r.error || ''));
let sp = (await call('getShop')).result.products.find(p => p.id === id);
ok(sp.sale && sp.sale.price === 310, '進行中 310 ' + JSON.stringify(sp.sale));
let q = await call('quote', '', [{ id, qty: 1 }], false, '');
ok(JSON.stringify(q).includes('310'), 'quote 310 ' + JSON.stringify(q).slice(0, 200));
const act = DB['活動'][DB['活動'].length - 1]; act.end_at = undefined;
const k = Object.keys(act).find(k => act[k] === future); act[k] = past;
globalThis.__cacheClear && __cacheClear();
sp = (await call('getShopPreview', tk)).result.products.find(p => p.id === id);
ok(!sp.sale, '過了時間恢復原價 ' + JSON.stringify(sp.sale));
r = await call('adminSaveActivity', tk, { name: '壞', from: '', to: '12/23', scope: '全館', val: '', lv: '', type: '折數', num: 90, min: '', when: '', days: '', on: true });
ok(!r.ok || (r.result && r.result.error) || /格式/.test(JSON.stringify(r)), '格式檢查');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
