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
const base = { price: 1200, type: '預購', arrival: '下單後4週', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 900, taxIncl: true, source: '', newBrand: 'TB', unlimited: true, stock: '' };

const N='⏳ 第三團預購：要等 1～2 個月(以上)、可以接受再下單🙇‍♀️';
r = await call('adminSaveProduct', tk, { ...base, name: '擴香', specs: [{ n: 'A', q: '', m: N, t: '舊標記' }, { n: 'B', q: '' }] }); ok(r.ok, 'save '+(r.error||''));
const P0 = DB['商品'].find(p => p.name === '擴香'), id = P0.id;
r = await call('placeOrder', { name: '王小明', phone: '0912345678', items: [{ id: id+'~A', qty: 1 }, { id: id+'~B', qty: 1 }] }); ok(r.ok, 'order '+(r.error||''));
const L = DB['訂單明細']; const la = L.find(l => l.product_id === id+'~A'), lb = L.find(l => l.product_id === id+'~B');
ok(la && /^擴香\(⏳ 第三團預購：要等 1～2 個月 以上 ,可以接受再下單🙇‍♀️\)$/.test(la.product_name), 'A 品名 '+(la&&la.product_name)); ok(lb && lb.product_name === '擴香', 'B 品名不加');
r = await call('getShop'); ok(r.result.products.find(p=>p.id===id).specNote.A === N, '前台提醒原文');
const pn = code.INTERNAL.plainName_; ok(pn({品名: la.product_name, 商品ID: id+'~A'}, {[id]:'擴香'}) === '擴香' && pn({品名:'別的(大)', 商品ID: id}, {[id]:'擴香'}) === '別的(大)', '發票/刷卡品名');
const sid='S1'; DB['出貨單'].push({ id: NEXT++, ship_id: sid, order_id: la.order_id, status: '待刷卡', pay_method: '刷卡', total: 1200, shipping: 0, line_id: 'U0912345678', items:'' }); la.ship_id = sid;
r = await call('memberPayStart', 'Lt0912345678', sid); ok(!/第三團/.test(JSON.stringify(r)) && /擴香/.test(JSON.stringify(r)), '刷卡頁 '+JSON.stringify(r).slice(0,200));
process.exit(fails ? 1 : 0);
