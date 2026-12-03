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
let AFTER = []; const call = async (fn, ...args) => { const { body, after } = await execute({ fn, args, db: fakeDb, env: { props: { COOLBAU_ARR_SECRET: "x".repeat(20), LINE_MSG_TOKEN: 't' } } }); AFTER = after; return body; };
DB['設定'].push({ key: '到貨管理員LINE', value: 'Uadmin1234' }, { key: '酷柏通知對象', value: 'Uadmin5678' });
// 酷柏下架同步
const P = (id, o) => DB['商品'].push(Object.assign({ id, name: '品' + id, categories: '', sale_type: '預購', price: 100, stock: null, arrival: '', on_sale: 'Y', specs: '' }, o));
P('P1'); P('P2'); P('P3'); P('P4', { sale_type: '現貨', stock: 3 }); P('P5'); P('P6'); P('P7', { on_sale: 'N' });
for (let i = 8; i <= 20; i++) P('P' + i);
const map = (proid, pid) => DB['設定'].push({ key: '酷柏對照 ' + proid + '|*', value: pid + '|' });
map('100', 'P1'); map('200', 'P2'); map('201', 'P2'); map('300', 'P3'); map('400', 'P4');
map('500', 'P5'); DB['設定'].push({ key: '現貨 P5', value: JSON.stringify({ '': [[2, 80]] }) });
map('600', 'P6'); map('700', 'P7');
for (let i = 8; i <= 20; i++) map(String(i * 1000), 'P' + i);
let RESP = (ids) => ({ ok: true, list: ids.filter(x => x !== '300').map(x => ({ id: x, on: !['100', '200', '400', '500', '700'].includes(x) })) });
globalThis.fetch = async (u, o) => ({ json: async () => RESP(JSON.parse(o.body).ids) });
const pr = (id) => DB['商品'].find(x => x.id === id);
let r = await call('cbOffSync');
ok(r.ok, 'run ' + JSON.stringify(r).slice(0, 300));
ok(pr('P1').on_sale === 'N', 'P1 下架');
ok(pr('P2').on_sale === 'Y', 'P2 部分下架不動');
ok(pr('P3').on_sale === 'N', 'P3 查不到 → 下架');
ok(pr('P4').on_sale === 'Y', 'P4 現貨有庫存不動');
ok(pr('P5').on_sale === 'Y' && Number(pr('P5').stock) === 0, 'P5 只賣現貨 stock=' + pr('P5').stock);
ok(pr('P6').on_sale === 'Y' && pr('P8').on_sale === 'Y', 'P6/P8 上架中不動');
ok(DB['操作紀錄'].filter(x => x.action === '酷柏下架同步').length === 3, 'log 3 筆 ' + JSON.stringify(DB['操作紀錄'].slice(-3)).slice(0,300));
r = await call('cbOffSync'); ok(r.ok && r.result.skip === '剛跑過', '節流');
const reset = () => { DB['設定'] = DB['設定'].filter(x => x.key !== '酷柏下架同步時間'); };
reset(); RESP = () => ({ ok: false, err: 'x' }); r = await call('cbOffSync'); ok(r.ok && /失敗/.test(r.result.skip) && pr('P6').on_sale === 'Y', '查詢失敗不動');
reset(); RESP = () => ({ ok: true, list: [] }); r = await call('cbOffSync'); ok(r.ok && r.result.skip && pr('P6').on_sale === 'Y', '空清單不動');
reset(); RESP = (ids) => ({ ok: true, list: ids.map(x => ({ id: x, on: false })) }); r = await call('cbOffSync'); ok(r.ok && r.result.skip === '數量異常' && pr('P8').on_sale === 'Y', '大量異常暫停 ' + JSON.stringify(r.result));
ok(AFTER.filter(a => a.type === 'fetch' && /message\/push/.test(a.f.url)).length === 2, '異常 LINE 通知 2 位管理員');
reset(); r = await call('cbOffSync'); ok(r.result.skip === '數量異常' && AFTER.filter(a => a.type === 'fetch').length === 0, '同一天同樣異常不重複通知');
// 連續失敗 6 次才通知一次
DB['設定'] = DB['設定'].filter(x => x.key !== '酷柏下架同步失敗次數'); RESP = () => ({ ok: false }); let pushes = [];
for (let i = 1; i <= 7; i++) { reset(); r = await call('cbOffSync'); pushes.push(AFTER.filter(a => a.type === 'fetch').length); }
ok(pushes.join(',') === '0,0,0,0,0,2,0', '失敗第 6 次通知 ' + pushes.join(','));
reset(); RESP = (ids) => ({ ok: true, list: ids.map(x => ({ id: x, on: true })) }); r = await call('cbOffSync'); ok(!(Number(DB['設定'].find(x => x.key === '酷柏下架同步失敗次數').value) > 0), '成功後失敗次數歸零');
let d0 = DB['商品'].map(x => x.on_sale).join(); RESP = (ids) => ({ ok: true, list: ids.map(x => ({ id: x, on: x !== '6000' && x !== '600' })) }); r = await call('cbOffSync', 'dry'); ok(r.result.dry && r.result.plan.length === 1 && DB['商品'].map(x => x.on_sale).join() === d0, '試跑不寫入 ' + JSON.stringify(r.result));
if (fails) { console.log(fails + ' FAILED'); process.exit(1); } else console.log('ALL OK');
