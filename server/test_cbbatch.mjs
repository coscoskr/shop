// 酷柏大量到貨分批:中間幾批先入帳、通知合併到最後一批;重送不重複;以及「分給 K…」把寫法不同的訂單分出去
import { createHmac } from 'node:crypto';
import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { handleCoolbau } from './core.js';
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map();
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const apply = (ops) => { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
  if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
  else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
  else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } };
const load = () => { const td = {}; for (const n in TABLES) td[n] = DB[n].map(r => ({ ...r })); return td; };
const PROPS = { LINE_MSG_TOKEN: 'tok' };
const fakeDb = { async withTx(fn) { return fn({ async loadAll() { return { tableData: load(), kv: KV, props: PROPS }; }, async commit(ops) { apply(ops); } }); } };
const run = (fn) => { const rt = createRuntime({ H: code.H, tableData: load(), kv: KV, props: PROPS, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset(); const r = fn(code.INTERNAL); apply(rt.collectOps()); return { r, push: rt.fetchQueue.map(f => JSON.parse(f.opt.payload)) }; };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
run((I) => { I.setup(); });
let sent = [], ai = 0;
globalThis.fetch = async (url, init) => { if (/anthropic/.test(url)) { ai++; return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: '{"items":[]}' }] }), text: async () => '' }; } if (/api\.line\.me/.test(url)) { const j = JSON.parse(init.body); sent.push({ to: j.to, text: JSON.stringify(j.messages) }); } return { ok: true, status: 200, json: async () => ({}), text: async () => '' }; };
const SECRET = 'test-secret-0123456789abcdef', env = { props: { LINE_MSG_TOKEN: 'tok', ANTHROPIC_API_KEY: 'k', COOLBAU_ARR_SECRET: SECRET } };
const post = async (d) => { const body = JSON.stringify({ v: 1, ts: Math.floor(Date.now() / 1000), ...d }); const r = await handleCoolbau({ rawBody: body, signature: createHmac('sha256', SECRET).update(body).digest('hex'), db: fakeDb, env }); if (r.later) await r.later; return r.body; };
const prod = (id, name, specs) => { DB['商品'].push({ id, name, categories: '', sale_type: '預購', price: 1000, stock: null, specs, on_sale: 'Y', brand: '' }); DB['商品_內部'].push({ product_id: id, vendor: '酷柏', cost: 500, cost_tax_incl: 'N', source: '韓國', locked: 'N' }); };
prod('P001', '甲商品', ''); prod('P002', '乙商品', ''); prod('P003', 'PDRN煥顏修護霜60ml', '');
DB['設定'].push({ key: '到貨管理員LINE', value: 'UADMIN' }, { key: '酷柏對照 1|11', value: 'P001|' }, { key: '酷柏對照 2|22', value: 'P002|' }, { key: '酷柏對照 3|33', value: 'P003|' });
const order = (id, at, lid) => DB['訂單'].push({ order_id: id, ordered_at: at, name: '客' + id, phone: '0912345678', status: '處理中', subtotal: 1000, shipping: 0, total: 1000, line_id: lid });
const line = (oid, pid, spec, qty) => DB['訂單明細'].push({ id: NEXT++, order_id: oid, product_id: pid, product_name: pid, qty, unit_price: 1000, line_total: 1000 * qty, arrival_status: '未到貨', shippable: '', ship_requested: '', ship_id: '', sale_type: '預購', vendor: '酷柏', cost: 500, cost_tax_incl: 'N', source: '', vendor_payment_id: '', spec });
const L = (oid, pid) => DB['訂單明細'].filter(r => r.order_id === oid && r.product_id === pid)[0];
const A = { proid: 1, specid: 11, title: '甲', spec: '標準', qty: 1, price: 480, single: 1, lots: [[1, 480, '901']] }, B = { proid: 2, specid: 22, title: '乙', spec: '標準', qty: 1, price: 470, single: 1, lots: [[1, 470, '902']] };
order('O1', '2026-11-01 10:00:00', 'U1'); line('O1', 'P001', '', 1); line('O1', 'P002', '', 1);

let r = await post({ type: 'arrival', batch: 'g1', more: 1, items: [A] });
ok(r.ok && r.auto === 1 && r.more === 1 && L('O1', 'P001').arrival_status === '已到貨', '中間批:照常入帳 ' + JSON.stringify(r));
ok(sent.length === 0, '中間批:還沒發任何通知');
r = await post({ type: 'arrival', batch: 'g1', more: 1, items: [A] });
ok(r.dup && sent.length === 0, '中間批重送:不重複入帳、不發通知');
r = await post({ type: 'arrival', batch: 'g2', items: [B] });
ok(L('O1', 'P002').arrival_status === '已到貨' && sent.filter(x => x.to === 'U1').length === 1, '最後一批:客人只收到一則');
ok(/P001|甲商品/.test(sent.find(x => x.to === 'U1').text) && /乙商品/.test(sent.find(x => x.to === 'U1').text), '那一則包含兩批的商品');
ok(sent.filter(x => x.to === 'UADMIN').length === 1 && !KV.has('cbdefer'), '管理員一則、暫存清空');
sent = []; r = await post({ type: 'arrival', batch: 'g2', items: [B] });
ok(r.dup && sent.length === 0, '最後一批重送:不重複發');

// 回應遺失:中間批已入帳,酷柏重送時它變成最後一批(同批號、沒有 more)→ 要補發
order('O2', '2026-11-02 10:00:00', 'U2'); line('O2', 'P001', '', 1);
const A2 = { ...A, lots: [[1, 480, '903']] };
await post({ type: 'arrival', batch: 'g3', more: 1, items: [A2] });
r = await post({ type: 'arrival', batch: 'g3', items: [A2] });
ok(r.dup && sent.filter(x => x.to === 'U2').length === 1, '重送成最後一批:補發通知');
// 最後一批一直沒來 → 每日 poke 補發
sent = []; order('O3', '2026-11-03 10:00:00', 'U3'); line('O3', 'P001', '', 1);
await post({ type: 'arrival', batch: 'g4', more: 1, items: [{ ...A, lots: [[1, 480, '904']] }] });
await post({ type: 'poke' });
ok(sent.filter(x => x.to === 'U3').length === 1, 'poke 補發');
// 中間批有新品項 → 最後一批才請管理員對應一次
sent = []; ai = 0;
await post({ type: 'arrival', batch: 'g5', more: 1, items: [{ proid: 77, specid: 1, title: '沒見過的商品', spec: '紅', qty: 1, price: 9, lots: [[1, 9, '905']] }] });
ok(ai === 0, '中間批不問對應');
await post({ type: 'arrival', batch: 'g6', items: [] });
ok(ai === 1 && sent.some(x => x.to === 'UADMIN' && /沒見過的商品/.test(x.text)), '最後一批才問一次對應');

// 分給:PDRN 現在沒有規格,舊訂單殘留規格「PD3」
sent = []; order('O11', '2026-11-05 10:00:00', 'U11'); line('O11', 'P003', 'PD3', 2); order('O12', '2026-11-04 10:00:00', 'U12'); line('O12', 'P003', 'PD3', 1); order('O13', '2026-11-06 10:00:00', 'U13'); line('O13', 'P003', 'PD3', 4);
const PD = (q, w) => ({ proid: 3, specid: 33, title: 'PDRN', spec: '標準', qty: q, price: 1377, single: 1, lots: [[q, 1377, w]] });
r = await post({ type: 'arrival', batch: 'p1', items: [PD(5, '910')] });
const K = DB['庫存進貨'].find(x => x.product_id === 'P003');
ok(r.auto === 0 && K && K.qty == 5 && sent.some(x => x.to === 'UADMIN' && x.text.includes('分給 ' + K.order_id)), '寫法不同:先留著,訊息教她回「分給」');
let t = run((I) => I.arrText_('UADMIN', '分給 ' + K.order_id + ' O12'));
ok(L('O12', 'P003').arrival_status === '已到貨' && L('O11', 'P003').arrival_status === '未到貨' && DB['庫存進貨'].find(x => x.product_id === 'P003').qty == 4, '指定訂單:只分給 O12,剩 4');
t = run((I) => I.arrText_('UADMIN', '分給 ' + K.order_id));
ok(L('O11', 'P003').arrival_status === '已到貨' && L('O13', 'P003').arrival_status === '已到貨' && L('O13', 'P003').qty == 2, '照下單順序:O11 兩件,O13 先到兩件(拆單)');
ok(!DB['庫存進貨'].some(x => x.product_id === 'P003') && t.push.some(x => x.to === 'U11') && Number(L('O11', 'P003').cost) === 1377, '分完移除、通知客人、成本寫入');
ok(DB['訂單明細'].filter(x => x.order_id === 'O13').reduce((a, x) => a + Number(x.qty), 0) === 4, 'O13 總數仍是 4');
r = await post({ type: 'arrival', batch: 'p2', items: [PD(2, '911')] });
ok(r.auto === 1 && DB['訂單明細'].filter(x => x.order_id === 'O13' && x.arrival_status === '已到貨').reduce((a, x) => a + Number(x.qty), 0) === 4, '下次同款自動分,不用再確認');
r = await post({ type: 'arrival', batch: 'p3', items: [PD(5, '910')] });
ok(r.already === 5 && !r.auto, '分出去的批發單重送 → 不重複入帳');
r = await post({ type: 'cost', items: [{ wid: '911', cost: 1300 }] });
ok(r.updated === 1, '之後更正成本仍找得到訂單');
t = run((I) => I.arrText_('UADMIN', '分給 K999999999')); ok(/找不到/.test(t.r.reply), '編號不存在');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
