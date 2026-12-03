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
DB['商品'].push({ id: 'P9', name: '聖誕驚喜大禮包', categories: '', sale_type: '現貨', price: 1999, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P8', name: '面膜', categories: '', sale_type: '現貨', price: 410, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
let r = await call('adminSaveProduct', tk, { id: 'P9', name: '聖誕驚喜大禮包', price: 1999, type: '現貨', stock: 10, cats: [], on: true, specs: [], wish: '想要的品項、喜歡的香味' });
ok(r.ok, 'save wish ' + (r.error || ''));
r = await call('getShop'); const p9 = r.result.products.find(p => p.id === 'P9'), p8 = r.result.products.find(p => p.id === 'P8');
ok(p9.wish === '想要的品項、喜歡的香味' && p8.wish === '', 'shop exposes wish prompt');
r = await call('placeOrder', { name: '王小明', phone: '0912345678', email: 'a@b.co', items: [{ id: 'P9', qty: 1 }, { id: 'P8', qty: 1 }], wishes: { P9: '想要手鍊！不要棉被', P8: '不該出現' }, note: '請包裝' });
const od = DB['訂單'][DB['訂單'].length - 1];
ok(r.ok && /🎁聖誕驚喜大禮包 許願:想要手鍊！不要棉被/.test(od.note) && /請包裝/.test(od.note) && !/不該出現/.test(od.note), 'note: ' + JSON.stringify(od.note) + ' ' + (r.error || ''));
r = await call('placeOrder', { name: '李', phone: '0922345678', email: 'b@b.co', items: [{ id: 'P8', qty: 1 }], wishes: { P9: '沒買' } });
ok(r.ok && !/許願/.test(DB['訂單'][DB['訂單'].length - 1].note || ''), 'wish ignored if product not bought');
r = await call('adminInit', tk); console.log(Object.keys(r.result||{}), r.error); ok((r.result.products).find(p => p.id === 'P9').wish === '想要的品項、喜歡的香味', 'admin sees wish');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
