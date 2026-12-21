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
await call('adminSaveProduct', tk, { ...base, name: '護手霜', specs: [{ n: 'CHAMO', q: 0 }, { n: 'BOTTARI（排隊中）', q: 0 }] });
const PR = DB['商品'].find(p => p.name === '護手霜'), id = PR.id;
// 種:現貨、訂單明細、庫存表、酷柏對照都用舊名
DB['設定'].push({ key: '現貨 ' + id, value: JSON.stringify({ 'BOTTARI（排隊中）': [[3, 950]] }) }, { key: '酷柏對照 6155|*', value: id + '|BOTTARI（排隊中）' });
DB['訂單明細'].push({ id: NEXT++, order_id: 'O1', product_id: id + '~BOTTARI（排隊中）', product_name: '護手霜', qty: 1, unit_price: 1200, line_total: 1200, arrival_status: '已到貨', ordered_status: '已叫貨', ship_id: '' },
  { id: NEXT++, order_id: 'O2', product_id: id + '~BOTTARI（排隊中）~2', product_name: '護手霜', qty: 1, unit_price: 1200, line_total: 1200, arrival_status: '待到貨', ordered_status: '已叫貨', ship_id: '' },
  { id: NEXT++, order_id: 'O3', product_id: id + '~CHAMO', product_name: '護手霜', qty: 1, unit_price: 1200, line_total: 1200, arrival_status: '待到貨', ordered_status: '已叫貨', ship_id: '' });
DB['庫存進貨'].push({ id: NEXT++, order_id: 'K1', product_id: id, product_name: '護手霜', spec: 'BOTTARI（排隊中）', qty: 4, arrival_status: '已到貨' });

r = await call('adminSaveProduct', tk, { ...base, id, name: '護手霜', specs: [{ n: 'CHAMO', q: 0, o: 'CHAMO' }, { n: 'BOTTARI', q: 0, o: 'BOTTARI（排隊中）' }] });
ok(r.ok, 'save ' + (r.error || ''));
const rdy = JSON.parse(DB['設定'].find(s => s.key === '現貨 ' + id).value);
ok(rdy['BOTTARI'] && rdy['BOTTARI'][0][0] === 3 && !rdy['BOTTARI（排隊中）'], '現貨改名 ' + JSON.stringify(rdy));
ok(DB['訂單明細'].filter(l => l.product_id === id + '~BOTTARI' || l.product_id === id + '~BOTTARI~2').length === 2, '訂單明細改名(含 ~2)');
ok(DB['訂單明細'].some(l => l.product_id === id + '~CHAMO'), '其他規格不動');
ok(DB['庫存進貨'][0].spec === 'BOTTARI', '庫存表改名');
ok(DB['設定'].find(s => s.key === '酷柏對照 6155|*').value === id + '|BOTTARI', '酷柏對照改名');
ok(DB['操作紀錄'].some(l => /規格改名/.test(l.detail || '')), '寫進操作紀錄');
r = await call('getShop'); const sp = r.result.products.find(p => p.id === id);
ok(JSON.stringify(sp).includes('BOTTARI') && !JSON.stringify(sp).includes('排隊中'), '前台規格');
// 交換兩個規格名稱的情況(新名稱是原本另一個規格)不自動改

r = await call('adminSaveProduct', tk, { ...base, id, name: '護手霜', specs: [{ n: 'BOTTARI', q: 0, o: 'CHAMO' }, { n: 'CHAMO', q: 0, o: 'BOTTARI' }] });
ok(DB['訂單明細'].some(l => l.product_id === id + '~CHAMO' && l.order_id === 'O3'), '互換名稱不自動改');
// 商品改名:訂單明細、庫存表、出貨單品項一起改
DB['出貨單'].push({ id: NEXT++, ship_id: 'S9', order_id: 'O1', status: '待出貨', items: '護手霜#BOTTARI×1、別的護手霜×1' });
DB['訂單明細'].find(l => l.order_id === 'O1').ship_id = 'S9';
r = await call('adminSaveProduct', tk, { ...base, id, name: '護手霜30ml', specs: [{ n: 'BOTTARI', q: 0, o: 'BOTTARI' }, { n: 'CHAMO', q: 0, o: 'CHAMO' }] });
ok(r.ok, 'rename save ' + (r.error || ''));
ok(DB['訂單明細'].filter(l => l.product_name === '護手霜30ml').length === 3, '訂單明細品名');
ok(DB['庫存進貨'][0].product_name === '護手霜30ml', '庫存表品名');
ok(DB['出貨單'].find(x => x.ship_id === 'S9').items === '護手霜30ml#BOTTARI×1、別的護手霜×1', '出貨單品項 ' + DB['出貨單'].find(x => x.ship_id === 'S9').items);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
