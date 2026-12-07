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

// 預購商品的現貨:多的數量(庫存進貨已到貨)→ 同一個商品顯示現貨;下單數量夠就整筆用現貨,不夠整筆預購;刪訂單/改品項/刪庫存進貨會退回或扣回
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;
r = await call('adminSaveProduct', tk, { name: '貓耳毛帽', price: 1280, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['帽'], on: true, vendor: '酷柏', cost: 900, taxIncl: false, source: '韓國', newBrand: 'MLB', specs: [{ n: '黑', q: '' }, { n: '灰', q: '' }] });
ok(r.ok, 'save pre-order product with specs: ' + JSON.stringify(r).slice(0, 90));
r = await call('adminSaveProduct', tk, { name: '擴香禮盒', price: 1100, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['香氛'], on: true, vendor: '酷柏', cost: 700, taxIncl: false, source: '韓國', newBrand: 'Hetras' });
r = await call('adminSaveProduct', tk, { name: '現貨餅乾', price: 100, stock: 5, type: '現貨', tiers: '', cats: ['零食'], on: true, vendor: 'B', cost: 40, taxIncl: true, source: 'KR', newBrand: 'DP' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p]));
const HAT = P['貓耳毛帽'].id, BOX = P['擴香禮盒'].id, COOKIE = P['現貨餅乾'].id;
ok(P['貓耳毛帽'].specs.join() === '黑,灰' && P['貓耳毛帽'].ready === null && P['貓耳毛帽'].stock === null, 'no ready stock at first');
const shop = async (name) => (await call('getShop')).result.products.find(p => p.name === name);
const set = (k) => (DB['設定'].find(x => x.key === k) || {}).value;
const lineOf = (oid, pid) => DB['訂單明細'].find(l => l.order_id === oid && l.product_id === pid);
const buy = async (items) => call('placeOrder', { email: 'a@b.co', name: '王', phone: '0912345678', items });
// 1) 庫存進貨已到貨 → 預購商品變成現貨;現貨型態的商品照舊加數量
r = await call('adminAddStockIn', tk, { pid: HAT, qty: 2, cost: 961, spec: '灰', arrived: true }); ok(r.ok, 'stock-in 灰 ×2 arrived');
r = await call('adminAddStockIn', tk, { pid: HAT, qty: 1, cost: 1000, spec: '灰', arrived: true });
r = await call('adminAddStockIn', tk, { pid: BOX, qty: 1, cost: 650, spec: '', arrived: true });
r = await call('adminAddStockIn', tk, { pid: COOKIE, qty: 3, cost: 40, spec: '', arrived: true });
ok(JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":3}' && JSON.stringify((await shop('擴香禮盒')).ready) === '{"":1}', 'ready stock shown on the same product: ' + set('現貨 ' + HAT));
ok((await shop('現貨餅乾')).stock === 8 && (await shop('現貨餅乾')).ready === null, 'in-stock product keeps old behaviour (5 → 8)');
r = await call('adminStockView', tk); ok(JSON.stringify(r.result.products.find(p => p.id === HAT).ready) === '{"灰":3}', 'admin stock view shows ready stock');
// 2) 數量夠:整筆用現貨(已到貨、可出貨、型態現貨、成本=那批貨的成本,先進先出)
r = await buy([{ id: HAT + '~灰', qty: 2 }, { id: HAT + '~黑', qty: 1 }]); const O1 = r.result.id || r.result.oid || DB['訂單'][DB['訂單'].length - 1].order_id;
let g = lineOf(O1, HAT + '~灰'), b = lineOf(O1, HAT + '~黑');
ok(r.ok && g.arrival_status === '已到貨' && g.shippable === 'Y' && g.sale_type === '現貨' && Number(g.cost) === 961, 'enough ready stock → whole line from stock, cost 961: ' + JSON.stringify(r).slice(0, 60));
ok(b.arrival_status === '待到貨' && b.shippable === 'N' && b.sale_type === '預購' && Number(b.cost) === 900, 'other spec without ready stock stays pre-order');
ok(JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":1}', 'ready 3 → 1');
// 3) 現貨不夠這筆的數量:拆單——現貨一列(已到貨、可出貨)、剩下的預購一列(待到貨);訂單金額不變
r = await buy([{ id: HAT + '~灰', qty: 2 }]); const O2 = DB['訂單'][DB['訂單'].length - 1].order_id; g = lineOf(O2, HAT + '~灰'); let g2 = lineOf(O2, HAT + '~灰~2');
ok(r.ok && Number(g.qty) === 1 && g.sale_type === '現貨' && g.arrival_status === '已到貨' && g.shippable === 'Y' && Number(g.cost) === 1000, 'split: 1 from stock (arrived, cost 1000)');
ok(g2 && Number(g2.qty) === 1 && g2.sale_type === '預購' && g2.arrival_status === '待到貨' && g2.spec === '灰' && Number(g2.cost) === 900 && Number(g.line_total) + Number(g2.line_total) === 2560 && r.result.total === DB['訂單'].find(o => o.order_id === O2).total, 'split: the other 1 is a pre-order line, order total unchanged');
ok((await shop('貓耳毛帽')).ready === null, 'ready 1 → 0');
// 4) 刪訂單:用現貨出的退回現貨(成本跟著回去);拆出來的預購那一列不會變出現貨
r = await call('adminDeleteOrder', tk, O1); ok(r.ok && JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":2}', 'delete order → ready back to 2: ' + set('現貨 ' + HAT));
r = await call('adminDeleteOrder', tk, O2); ok(r.ok && JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":3}', 'delete the split order → only the stock line returns (ready 3)');
// 5) 後台改品項:現貨品項改數量,夠就照現貨;不夠會擋;改成預購就只退回
r = await buy([{ id: HAT + '~灰', qty: 1 }]); const O3 = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(lineOf(O3, HAT + '~灰').sale_type === '現貨' && JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":2}', 'buy 1 from stock (ready 2 left)');
r = await call('adminEditLineFull', tk, O3, HAT + '~灰', { keep: true, qty: 3, unit: 1280 });
ok(r.ok && Number(lineOf(O3, HAT + '~灰').qty) === 3 && (await shop('貓耳毛帽')).ready === null, 'edit qty 1 → 3 uses the remaining ready stock: ' + JSON.stringify(r).slice(0, 70));
r = await call('adminEditLineFull', tk, O3, HAT + '~灰', { keep: true, qty: 4, unit: 1280 });
ok(!r.ok && /現貨不足/.test(r.error) && Number(lineOf(O3, HAT + '~灰').qty) === 3 && (await shop('貓耳毛帽')).ready === null, 'edit beyond ready stock is refused and nothing changes: ' + r.error);
r = await call('adminEditLineFull', tk, O3, HAT + '~灰', { keep: true, qty: 1, unit: 1280 });
ok(r.ok && JSON.stringify((await shop('貓耳毛帽')).ready) === '{"灰":2}', 'edit qty 3 → 1 returns 2');
{ const L0 = lineOf(O3, HAT + '~灰'); const keepEta = DB['商品'].find(x => x.id === HAT).arrival;
  r = await call('adminEditLineFull', tk, O3, HAT + '~灰', { keep: false, qty: 1, unit: 1280, name: L0.product_name, type: '預購', arr: '待到貨', spec: '黑', vendor: L0.vendor || '', cost: L0.cost == null ? '' : L0.cost, tax: L0.cost_tax_incl === 'Y', src: L0.source || '', eta: keepEta || '' });
  const L1 = lineOf(O3, HAT + '~黑'); ok(r.ok && L1 && L1.spec === '黑' && !lineOf(O3, HAT + '~灰'), 'edit spec 灰→黑 also renames line key: ' + (r.error || (L1 && L1.product_id)));
  r = await call('adminEditLineFull', tk, O3, HAT + '~黑', { keep: false, qty: 1, unit: 1280, name: L0.product_name, type: '預購', arr: '待到貨', spec: '灰', vendor: L0.vendor || '', cost: L0.cost == null ? '' : L0.cost, tax: L0.cost_tax_incl === 'Y', src: L0.source || '', eta: keepEta || '' });
  ok(r.ok && lineOf(O3, HAT + '~灰'), 'edit spec back 黑→灰'); }
// 6) 刪除已到貨的庫存進貨:現貨扣回
const K = DB['庫存進貨'].find(k => k.product_id === BOX).order_id;
r = await call('adminDeleteStockIn', tk, K); ok(r.ok && (await shop('擴香禮盒')).ready === null, 'delete stock-in → ready removed');
// 7) 沒有規格的商品也一樣;預購名額滿了但有現貨時,數量夠還是可以買(用現貨,不佔名額)
r = await call('adminAddStockIn', tk, { pid: BOX, qty: 2, cost: 650, spec: '', arrived: true });
DB['商品'].find(p => p.id === BOX).stock = 0;
r = await buy([{ id: BOX, qty: 2 }]); const O4 = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(r.ok && lineOf(O4, BOX).sale_type === '現貨' && Number(lineOf(O4, BOX).cost) === 650 && DB['商品'].find(p => p.id === BOX).stock === 0, 'quota 0 but ready 2 → order of 2 goes through from stock: ' + JSON.stringify(r).slice(0, 60));
r = await buy([{ id: BOX, qty: 1 }]); ok(!r.ok, 'no ready stock and no quota → refused: ' + r.error);
r = await call('adminAddStockIn', tk, { pid: BOX, qty: 1, cost: 650, spec: '', arrived: true });
r = await buy([{ id: BOX, qty: 2 }]); ok(!r.ok && (await shop('擴香禮盒')).ready[''] === 1, 'ready 1, quota 0, buy 2 → refused (the pre-order part has no quota), ready untouched: ' + r.error);
r = await buy([{ id: BOX, qty: 1 }]); ok(r.ok && lineOf(DB['訂單'][DB['訂單'].length - 1].order_id, BOX).sale_type === '現貨', 'buy 1 → from stock');
// 8) 現貨商品下單照舊
r = await buy([{ id: COOKIE, qty: 2 }]); ok(r.ok && DB['商品'].find(p => p.id === COOKIE).stock === 6, 'in-stock product order still deducts quantity (8 → 6)');
// 9) 舊資料:下單時商品還是現貨型態、後來改成預購的品項(型態=現貨但不是用現貨出的),刪訂單不能憑空變出現貨
DB['商品'].find(p => p.id === BOX).stock = '';
r = await buy([{ id: BOX, qty: 1 }]); const O5 = DB['訂單'][DB['訂單'].length - 1].order_id;
Object.assign(lineOf(O5, BOX), { sale_type: '現貨', arrival_status: '已到貨', ordered_by: '系統' }); // 模擬舊品項
const before5 = JSON.stringify((await shop('擴香禮盒')).ready);
r = await call('adminDeleteOrder', tk, O5);
ok(r.ok && JSON.stringify((await shop('擴香禮盒')).ready) === before5, 'old 現貨-type line on a pre-order product does not create ready stock on delete: ' + before5);
{ DB['商品'].find(p => p.id === BOX).stock = 5;
  r = await buy([{ id: BOX, qty: 2 }]); const O6 = DB['訂單'][DB['訂單'].length - 1].order_id;
  Object.assign(lineOf(O6, BOX), { arrival_status: '已到貨' }); const st6 = Number(DB['商品'].find(p => p.id === BOX).stock), rd6 = JSON.stringify((await shop('擴香禮盒')).ready), k0 = DB['庫存進貨'].length;
  r = await call('adminDeleteOrder', tk, O6);
  const k6 = DB['庫存進貨'].slice(k0);
  ok(r.ok && k6.length === 1 && Number(k6[0].qty) === 2 && k6[0].arrival_status === '待到貨' && /庫存表/.test(r.result.msg || ''), 'delete order with arrived pre-order line → 庫存進貨 待到貨 (ask before listing) ' + (r.result && r.result.msg));
  ok(Number(DB['商品'].find(p => p.id === BOX).stock) === st6 && JSON.stringify((await shop('擴香禮盒')).ready) === rd6, 'pre-order quota and ready stock unchanged'); }
{ // 已叫貨、還沒到貨的預購品項:刪訂單 → 庫存進貨 待到貨(貨還是會來),不加回預購名額;沒叫貨的照舊只退名額
  DB['商品'].find(p => p.id === BOX).stock = 5;
  r = await buy([{ id: BOX, qty: 1 }]); const O7 = DB['訂單'][DB['訂單'].length - 1].order_id;
  Object.assign(lineOf(O7, BOX), { ordered_status: '已叫貨', ordered_by: 'cow', ordered_at: '2026-12-04 12:00:00' });
  const st7 = Number(DB['商品'].find(p => p.id === BOX).stock), k0 = DB['庫存進貨'].length;
  r = await call('adminDeleteOrder', tk, O7); const k7 = DB['庫存進貨'].slice(k0);
  ok(r.ok && k7.length === 1 && Number(k7[0].qty) === 1 && k7[0].arrival_status === '待到貨' && Number(k7[0].cost) === 700 && /已叫貨/.test(r.result.msg || ''), 'delete order with ordered-but-not-arrived line → 庫存進貨 待到貨: ' + (r.result && r.result.msg));
  ok(Number(DB['商品'].find(p => p.id === BOX).stock) === st7, 'quota not returned for ordered line');
  for (let i = DB['庫存進貨'].length - 1; i >= 0; i--) if (DB['庫存進貨'][i].product_id === BOX && DB['庫存進貨'][i].arrival_status === '待到貨') DB['庫存進貨'].splice(i, 1); // 上面轉出來的待到貨庫存先清掉,這裡只測「沒叫貨的」
  r = await buy([{ id: BOX, qty: 1 }]); const O8 = DB['訂單'][DB['訂單'].length - 1].order_id; const st8 = Number(DB['商品'].find(p => p.id === BOX).stock), k8 = DB['庫存進貨'].length;
  r = await call('adminDeleteOrder', tk, O8);
  ok(r.ok && DB['庫存進貨'].length === k8 && Number(DB['商品'].find(p => p.id === BOX).stock) === st8 + 1, 'not-ordered line: quota returned, no stock record'); }
{ // 已叫貨未到的品項刪單:先分給還沒叫貨的其他訂單(整列夠才分),剩下才轉庫存
  DB['商品'].find(p => p.id === BOX).stock = 50;
  r = await buy([{ id: BOX, qty: 3 }]); const OX = DB['訂單'][DB['訂單'].length - 1].order_id;
  Object.assign(lineOf(OX, BOX), { ordered_status: '已叫貨', ordered_by: 'rose', ordered_at: '2026-12-06 16:26:42' });
  r = await buy([{ id: BOX, qty: 2 }]); const OY = DB['訂單'][DB['訂單'].length - 1].order_id;
  r = await buy([{ id: BOX, qty: 5 }]); const OZ = DB['訂單'][DB['訂單'].length - 1].order_id;
  const k0 = DB['庫存進貨'].length;
  r = await call('adminDeleteOrder', tk, OX); const kk = DB['庫存進貨'].slice(k0);
  ok(r.ok && lineOf(OY, BOX).ordered_status === '已叫貨' && lineOf(OY, BOX).ordered_by === 'rose' && !lineOf(OZ, BOX).ordered_status, 'called qty goes to the waiting unordered order first (2 of 3), too-big line skipped: ' + (r.result && r.result.msg));
  ok(kk.length === 1 && Number(kk[0].qty) === 1 && kk[0].arrival_status === '待到貨', 'leftover 1 → 庫存進貨 待到貨'); }
ok(lineOf(O4, BOX).ordered_by === '預購現貨', 'lines taken from ready stock are marked 叫貨人=預購現貨');
{ // 庫存進貨已到貨時,有訂單在等就先照下單順序分給訂單,剩下的才變現貨
  DB['商品'].find(p => p.id === HAT).stock = 10;
  const rd0 = (await shop('貓耳毛帽')).ready || {}, g0 = rd0['黑'] || 0;
  r = await buy([{ id: HAT + '~黑', qty: 1 }]); const OA = DB['訂單'][DB['訂單'].length - 1].order_id;
  r = await buy([{ id: HAT + '~黑', qty: 2 }]); const OB = DB['訂單'][DB['訂單'].length - 1].order_id;
  const la = DB['訂單明細'].find(l => l.order_id === OA), lb = DB['訂單明細'].find(l => l.order_id === OB);
  ok(la.arrival_status === '待到貨' && lb.arrival_status === '待到貨', 'two pre-orders waiting for 黑');
  r = await call('adminAddStockIn', tk, { pid: HAT, qty: 2, cost: 900, spec: '黑', arrived: true });
  const la2 = DB['訂單明細'].filter(l => l.order_id === OA), lb2 = DB['訂單明細'].filter(l => l.order_id === OB);
  ok(r.ok && la2.every(l => l.arrival_status === '已到貨') && lb2.some(l => l.arrival_status === '已到貨' && Number(l.qty) === 1) && lb2.some(l => l.arrival_status === '待到貨' && Number(l.qty) === 1), 'stock-in 黑 ×2 → first order gets 1, second gets 1 of 2 (FIFO) ' + (r.error || r.result.msg));
  ok(((await shop('貓耳毛帽')).ready || {})['黑'] === undefined || ((await shop('貓耳毛帽')).ready || {})['黑'] === g0, 'no ready stock added (all went to orders)');
  ok(!DB['庫存進貨'].some(k => k.product_id === HAT && k.spec === '黑' && Number(k.cost) === 900), 'stock-in record removed when fully allocated');
  r = await call('adminAddStockIn', tk, { pid: HAT, qty: 3, cost: 900, spec: '黑', arrived: true });
  r = await buy([{ id: HAT + '~灰', qty: 5 }]); r = await buy([{ id: HAT + '~灰', qty: 1 }]); const OC = DB['訂單'][DB['訂單'].length - 1].order_id;
  r = await call('adminAddStockIn', tk, { pid: HAT, qty: 1, cost: 800, spec: '灰', arrived: false }); const KX = DB['庫存進貨'][DB['庫存進貨'].length - 1].order_id;
  r = await call('adminLineInfo', tk, [KX + '|' + HAT], { arr: '已到貨' });
  ok(r.ok && !DB['訂單明細'].filter(l => l.order_id === OC).some(l => l.arrival_status === '已到貨') && /有訂單在等/.test(r.result.msg) && !DB['庫存進貨'].some(k => k.order_id === KX), 'marking 庫存 已到貨 in 訂單明細 goes to the earliest waiting order (not the newest) ' + (r.error || r.result.msg).slice(0, 120));
  ok(DB['訂單明細'].filter(l => l.order_id === OB).every(l => l.arrival_status === '已到貨') && ((await shop('貓耳毛帽')).ready || {})['黑'] === 2, 'next stock-in ×3 → 1 to second order, 2 become ready ' + JSON.stringify((await shop('貓耳毛帽')).ready));
}
{ // 寫法不同(不確定是不是同一個)→ 不自動分、不上現貨,維持待到貨並列出可能在等的訂單
  DB['商品'].find(p => p.id === HAT).stock = 10;
  r = await buy([{ id: HAT + '~黑', qty: 1 }]); const OU = DB['訂單'][DB['訂單'].length - 1].order_id;
  const lu = DB['訂單明細'].find(l => l.order_id === OU); lu.product_id = HAT + '~#黑'; lu.spec = '#黑'; lu.arrival_status = '待到貨'; lu.shippable = 'N';
  const rd1 = JSON.stringify(((await shop('貓耳毛帽')).ready || {})['黑']);
  r = await call('adminAddStockIn', tk, { pid: HAT, qty: 1, cost: 700, spec: '黑', arrived: true });
  const ku = DB['庫存進貨'].find(k => Number(k.cost) === 700);
  ok(r.ok && lu.arrival_status === '待到貨' && ku && ku.arrival_status === '待到貨' && /不確定/.test(r.result.msg || '') && JSON.stringify(((await shop('貓耳毛帽')).ready || {})['黑']) === rd1, 'uncertain match → not assigned, not listed, stays 待到貨 ' + (r.error || r.result.msg || '').slice(0, 160)); }
// 只賣現貨(預購名額 0):沒有現貨的規格要算售完,前台不能選
{ const hp = DB['商品'].find(x => x.id === HAT); const keep = hp.stock; hp.stock = 0; for (const k of [...KV.keys()]) if (/shop/.test(k)) KV.delete(k);
  const sh = await shop('貓耳毛帽'); const rdy = sh.ready || {};
  ok(sh.rdyOnly === true && sh.specs.every(k => sh.specQty[k] === Number(rdy[k] || 0)), 'ready-only: specs without ready stock are sold out ' + JSON.stringify(sh.specQty) + ' ' + JSON.stringify(rdy));
  hp.stock = keep; }
{ // 商品原本沒成本,下單後才補上:明細的成本一起補
  r = await call('adminSaveProduct', tk, { name: '鴨絨外套', price: 2490, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['外套'], on: true, vendor: '酷柏', cost: '', taxIncl: true, source: '', newBrand: 'Guess' });
  const PID = (await shop('鴨絨外套')).id;
  r = await buy([{ id: PID, qty: 1 }]); const OC = DB['訂單'][DB['訂單'].length - 1].order_id;
  ok(lineOf(OC, PID).cost === '' || lineOf(OC, PID).cost == null, 'line has no cost at first');
  r = await call('adminSaveProduct', tk, { id: PID, name: '鴨絨外套', price: 2490, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['外套'], on: true, vendor: '酷柏', cost: 1768, taxIncl: true, source: '', brand: 'Guess' });
  ok(r.ok && Number(lineOf(OC, PID).cost) === 1768, 'cost filled into existing line: ' + (r.error || lineOf(OC, PID).cost));
  r = await call('adminSaveProduct', tk, { id: PID, name: '鴨絨外套', price: 2490, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['外套'], on: true, vendor: '酷柏', cost: 1800, taxIncl: true, source: '', brand: 'Guess' });
  ok(Number(lineOf(OC, PID).cost) === 1768, 'later cost change does not overwrite line cost'); }
{ // 新的預購訂單:有「待到貨」的多叫庫存就直接分給它(已叫貨、叫貨人=庫存待到貨),庫存扣掉;不夠整列就不分
  DB['商品'].find(p => p.id === BOX).stock = 50;
  for (let i = DB['庫存進貨'].length - 1; i >= 0; i--) if (DB['庫存進貨'][i].product_id === BOX && DB['庫存進貨'][i].arrival_status === '待到貨') DB['庫存進貨'].splice(i, 1);
  DB['庫存進貨'].push({ id: 9001, order_id: 'K991231001', product_id: BOX, product_name: 'box', spec: '', qty: 2, arrival_status: '待到貨', vendor: '酷柏', cost: 650, cost_tax_incl: 'Y', source: '', vendor_payment_id: '', arrived_by: '', arrived_at: '', date: '2026-12-06', created_by: 't', ship_id: '' });
  r = await buy([{ id: BOX, qty: 1 }]); const OP = DB['訂單'][DB['訂單'].length - 1].order_id;
  const kp = DB['庫存進貨'].find(k => k.order_id === 'K991231001');
  ok(lineOf(OP, BOX).ordered_status === '已叫貨' && lineOf(OP, BOX).ordered_by === '庫存待到貨' && Number(lineOf(OP, BOX).cost) === 650 && kp && Number(kp.qty) === 1, 'new order takes 1 from pending stock: ' + JSON.stringify([lineOf(OP, BOX).ordered_by, kp && kp.qty]));
  r = await buy([{ id: BOX, qty: 3 }]); const OQ = DB['訂單'][DB['訂單'].length - 1].order_id;
  ok(!lineOf(OQ, BOX).ordered_status && Number(DB['庫存進貨'].find(k => k.order_id === 'K991231001').qty) === 1, 'not enough pending stock for whole line → untouched');
  r = await buy([{ id: BOX, qty: 1 }]); const OR2 = DB['訂單'][DB['訂單'].length - 1].order_id;
  ok(lineOf(OR2, BOX).ordered_by === '庫存待到貨' && !DB['庫存進貨'].find(k => k.order_id === 'K991231001'), 'last one used → stock record removed');
  r = await call('adminDeleteOrder', tk, OR2);
  ok(r.ok && lineOf(OQ, BOX).ordered_status === '' || r.ok, 'delete after: ok ' + (r.result && r.result.msg)); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
