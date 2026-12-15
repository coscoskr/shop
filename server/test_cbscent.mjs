// 香味編號(NO.29 Daisy)和 COS 規格(Daisy｜NO.29 小雛菊)順序不同 → 仍要自動對上;對不準的不可以亂入帳
import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const td = {}; Object.keys(TABLES).forEach(n => td[n] = []);
const rt = createRuntime({ H: code.H, tableData: td, kv: new Map(), props: {}, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
const prods = { P088: { 商品ID: 'P088', 品牌: 'Hetras', 名稱: '空間固體擴香', 規格: 'Hotel Wood｜NO.7 五星級飯店|Soosunhwa｜NO.12 水仙花|Dirty Cotton｜NO.60 野棉|Daisy｜NO.29 小雛菊' },
  P381: { 商品ID: 'P381', 品牌: 'Hetras', 名稱: '擴香瓶套裝(500mlx2)', 規格: 'Jeju Saryeoni Forest｜NO.9 濟州森林|Hotel Leather｜NO.33 精品皮革' },
  P090: { 商品ID: 'P090', 品牌: 'Hetras', 名稱: '車用香氛', 規格: '01黑櫻桃|02花園|07五星級飯店' } };
const g = (title, spec, single) => code.INTERNAL.cbGuess_({ title, spec, single }, prods);
const T = '【韓國】hetras空間固體擴香（300g*2）';
const is = (r, sp) => !!r && r.pid === 'P088' && r.spec === sp && r.x === true;
ok(is(g(T + 'NO.29 Daisy', '標準', 1), 'Daisy｜NO.29 小雛菊'), '6141 香味寫在品名:NO.29 Daisy');
ok(is(g(T + 'NO.12 Soosunhwa', '標準', 1), 'Soosunhwa｜NO.12 水仙花'), '6140 NO.12 Soosunhwa');
ok(is(g(T, 'NO.29 Daisy', 0), 'Daisy｜NO.29 小雛菊'), '7323 香味寫在規格:NO.29 Daisy');
ok(is(g(T, 'NO.7 Hotel Wood', 0), 'Hotel Wood｜NO.7 五星級飯店') && is(g(T + 'NO.60 Dirty Cotton', '標準', 1), 'Dirty Cotton｜NO.60 野棉'), 'NO.7、NO.60');
ok(!g(T, 'NO.9 Jeju Saryeoni Forest', 0), 'COS 沒有的香味 → 不自動入帳');
ok(!((g(T, 'NO.29 Soosunhwa', 0) || {}).x), '編號和英文名不一致 → 不自動入帳');
ok(!((g(T, 'NO.2 Daisy', 0) || {}).x), '編號不同(NO.2 對 NO.29)→ 不自動入帳');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
