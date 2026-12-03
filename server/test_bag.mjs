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

const lg = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = lg.result.token;
DB['商品'].push({ id: 'P9', name: '聖誕驚喜大禮包', categories: '聖誕專區/大禮包', sale_type: '現貨', price: 1999, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P8', name: '手鍊', categories: '', sale_type: '現貨', price: 900, stock: 5, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P7', name: '貓耳帽', categories: '', sale_type: '現貨', price: 500, stock: '', arrival: '', on_sale: 'Y', specs: '白=3|黑=2' });
DB['商品'].push({ id: 'P6', name: '面膜', categories: '', sale_type: '預購', price: 400, stock: 0, arrival: '', on_sale: 'Y', specs: '' });
DB['設定'].push({ key: '聖誕專區上線通知', value: '2026-12-01 12:00' });
DB['設定'].push({ key: '現貨 P6', value: JSON.stringify({ '': [[4, 120]] }) });
let r = await call('placeOrder', { name: '王小明', phone: '0912345678', email: 'a@b.co', items: [{ id: 'P9', qty: 1 }, { id: 'P8', qty: 1 }] });
ok(r.ok, 'order ' + (r.error || ''));
r = await call('adminOrders', tk); const o = r.result.orders[0];
ok(o.items.find(i => i.pid === 'P9').bag && !o.items.find(i => i.pid === 'P8').bag, 'bag flag');
const st = id => DB['商品'].find(p => p.id === id);
const s8 = st('P8').stock;
r = await call('adminSaveBag', tk, o.id, 'P8', []); ok(!r.ok, 'non-bag refused');
r = await call('adminSaveBag', tk, o.id, 'P9', [{ pid: 'P7', qty: 1, cost: 300, st: true }]); ok(!r.ok && /規格/.test(r.error), 'spec required ' + r.error);
r = await call('adminSaveBag', tk, o.id, 'P9', [{ pid: 'P8', qty: 1, cost: 600, st: true }, { pid: 'P7', spec: '白', qty: 1, cost: 300, st: true }, { pid: 'P6', qty: 2, cost: 120, st: true }, { name: '小卡', qty: 1, cost: 10 }]);
ok(r.ok, 'save ' + (r.error || '') + ' ' + (r.result && r.result.msg));
const ln = () => DB['訂單明細'].find(l => String(l.product_id || Object.values(l)[1]) === 'P9') ;
r = await call('adminOrders', tk); let it = r.result.orders[0].items.find(i => i.pid === 'P9');
ok(it.cost === 1150 && it.bag.length === 4, 'line cost 1150: ' + it.cost);
ok(st('P8').stock === s8 - 1 && /白=2/.test(st('P7').specs), 'stock deducted ' + st('P8').stock + ' ' + st('P7').specs);
ok(/\[2,120\]/.test(DB['設定'].find(x => x.key === '現貨 P6').value), 'rdy deducted ' + DB['設定'].find(x => x.key === '現貨 P6').value);
r = await call('adminSaveBag', tk, o.id, 'P9', [{ pid: 'P8', qty: 99, cost: 1, st: true }]); ok(!r.ok && /庫存不足/.test(r.error), 'insufficient ' + r.error);
ok(st('P8').stock === s8 - 1, 'failed save leaves stock');
r = await call('adminSaveBag', tk, o.id, 'P9', [{ pid: 'P8', qty: 2, cost: 600, st: true }]); ok(r.ok, 'resave');
ok(st('P8').stock === s8 - 2 && /白=3/.test(st('P7').specs) && /\[4,120\]|\[2,120\],\[2,120\]/.test(DB['設定'].find(x => x.key === '現貨 P6').value), 'restore+re-deduct ' + st('P8').stock + st('P7').specs + DB['設定'].find(x => x.key === '現貨 P6').value);
r = await call('adminDeleteOrder', tk, o.id); ok(r.ok, 'delete ' + (r.error || ''));
ok(st('P8').stock === s8 + 1, 'delete restores bag + line ' + st('P8').stock);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
