/**
 * 🧮 買う前の確認の「次の決算」を、会社が東証に届け出た予定日で言い分ける (2026-12-05)。
 * stock-checker の earnings_schedule.py / pretrade_facts.py (flag EARNINGS_SCHEDULE_ENABLED) が
 * facts に next_earnings_kind ("scheduled" / "estimate" / "undecided") と、未定なら next_earnings_pub を足す。
 *
 *   node tests/pr30_pretrade_earnings_kind_2026_12_05.test.js
 *
 * - scheduled: 「決算の予定 M/D (会社の届け出・期間中)」・注記「決算の予定は会社が東証に届け出た日です。」
 * - estimate : 今と同じ「決算の推定 M/D (期間中)」・注記「…前年の同じ四半期の開示日からの推定です。」
 * - undecided: 「決算の予定日は未定 (M/D の届け出)」(推定で埋めない・期間中/外は付けない)
 * - kind が無い (ボットの flag OFF) → 今と 1 字も同じ
 */
const fs = require('fs'), vm = require('vm'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let bad = 0;
const chk = (ok, label) => { console.log(`  ${ok ? 'OK  ' : 'NG  '}${label}`); if (!ok) bad++; };
const all = scripts.join('\n');
function grab(name, prefix = '') {
  const i = all.indexOf(`${prefix}function ${name}(`);
  if (i < 0) throw new Error(`${name} not found`);
  let d = 0, k = all.indexOf('{', i);
  for (; k < all.length; k++) { if (all[k] === '{') d++; else if (all[k] === '}') { d--; if (!d) break; } }
  return all.slice(i, k + 1);
}
const constBlock = name => {
  const i = all.indexOf('const ' + name + ' =');
  if (i < 0) throw new Error(name + ' not found');
  return all.slice(i, all.indexOf(';', i) + 1);
};

const store = {};
const els = {};
const elem = id => (els[id] = els[id] || { innerHTML: '', value: '', placeholder: '' });
let responses = {};
const sb = {
  console, JSON, Promise, String, Number, Array, Object, Math, Set, Date,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); },
                  removeItem: k => { delete store[k]; } },
  document: { getElementById: id => elem(id) },
  window: {},
  ymdJST: () => '2026-12-07',
  H: [],
  fetch: async url => {
    const r = responses[url];
    const [status, body] = Array.isArray(r) ? r : [r || 404, {}];
    return { status, ok: status === 200, json: async () => body, headers: { get: () => '' } };
  },
};
vm.createContext(sb);
vm.runInContext([
  constBlock('GH_PRIVATE_REPO'), constBlock('PC_FILE'), constBlock('PC_CACHE_KEY'), constBlock('PC_REFRESH_MS'),
  constBlock('PC_DEFAULT_RULES'), 'let _pc = null; let _pcBusy = null;',
  grab('_escape'), grab('_num'), grab('_marketScheduleHtml'),
  grab('pcTick'), grab('pcToward'), grab('pcCode5'), grab('pcIsBiz'), grab('pcAddBiz'), grab('pcYen'), grab('pcMd'),
  grab('pcRangeBucket'), grab('pcPlan'), grab('_fetchPretrade', 'async '), grab('loadPretrade', 'async '), grab('_pcErrText'), grab('lhOn'), grab('_jstShort'), grab('_lhDives'), grab('lhDiveRow'), grab('lhDiveDay'), grab('lhDiveBefore'), grab('lhPretradeLine'), 'const LH_MAX = 3;', grab('renderPretrade'),
].join('\n'), sb);
const run = c => vm.runInContext(c, sb);

const RULES = { capital_jpy: 2500000, risk_per_trade_pct: 0.015, stop_loss_pct: 0.08, safety_stop_pct: 0.12,
  target_rr: 2, breakeven_trigger_rr: 1, time_stop_days: 10, max_positions: 5, max_position_pct: 0.4,
  max_total_exposure_pct: 1.0, lot_size: 100 };
const F = {
  sched: { next_earnings: '2026-12-10', next_earnings_kind: 'scheduled', ex: null, last_disclosure: null },
  est: { next_earnings: '2027-02-05', next_earnings_kind: 'estimate', ex: null, last_disclosure: null },
  und: { next_earnings: null, next_earnings_kind: 'undecided', next_earnings_pub: '2026-11-28', ex: null, last_disclosure: null },
  old: { next_earnings: '2026-12-10', ex: null, last_disclosure: null },   // flag OFF のボット (kind なし)
  none: { next_earnings: null, ex: null, last_disclosure: null },
};

console.log('■ pcPlan の earnings');
const plan = facts => {
  sb.__o = { price: 1000, code5: '37780', buyDate: '2026-12-07', rules: RULES, holidays: [], holdings: [], facts };
  return run('pcPlan(__o)');
};
let e = plan(F.sched).earnings || {};
chk(e.kind === 'scheduled' && e.date === '2026-12-10' && e.inWindow === true, '会社の予定 12/10 は期間中');
e = plan(F.est).earnings || {};
chk(e.kind === 'estimate' && e.date === '2027-02-05' && e.inWindow === false, '推定 2/5 は期間の外');
e = plan(F.und).earnings || {};
chk(e.kind === 'undecided' && e.date === null && e.pub === '2026-11-28' && e.inWindow === false, '未定は日付なし・届け出の日');
e = plan(F.old).earnings || {};
chk(e.kind === 'estimate' && e.date === '2026-12-10' && e.inWindow === true, 'kind が無ければ推定 (今と同じ)');
chk(plan(F.none).earnings === null, '日付も未定も無ければ出さない');

console.log('■ 画面');
const codes = { sched: '11110', est: '22220', und: '33330', old: '44440' };
const PAY = { as_of: '2026-12-05', rules: RULES, holidays: [],
  stocks: Object.fromEntries(Object.values(codes).map(c => [c, { n: 'テスト' + c, s: '', c: 1000, r: 2.0 }])),
  facts: Object.fromEntries(Object.entries(codes).map(([k, c]) => [c, F[k]])) };
const API = 'https://api.github.com/repos/hiroki300/trade-journal-private';
(async () => {
  store.tj_ghpat = 'x';
  responses = { [API + '/contents/pretrade.json?ref=main']: [200, PAY] };
  const show = k => { elem('pcCode').value = codes[k].slice(0, 4); run('renderPretrade()'); return elem('pcOut').innerHTML; };
  elem('pcCode').value = codes.sched.slice(0, 4);
  await run('loadPretrade(true)');

  const NOTE_EST = '決算日は前年の同じ四半期の開示日からの推定です。';
  const NOTE_SCHED = '決算の予定は会社が東証に届け出た日です。';
  let out = show('sched');
  chk(out.includes('⚠️ 決算の予定 12/10(木) (会社の届け出・期間中)'), '会社の予定: ' + (out.match(/[^>]*決算の予定[^<]*/) || [''])[0]);
  chk(out.includes(NOTE_SCHED) && !out.includes(NOTE_EST) && !out.includes('決算の推定'), '会社の予定には推定の注記を出さない');

  out = show('est');
  chk(out.includes('決算の推定 2/5(金) (期間の外)') && out.includes(NOTE_EST) && !out.includes(NOTE_SCHED), '推定は今と同じ');

  out = show('und');
  chk(out.includes('決算の予定日は未定 (11/28(土) の届け出)'), '未定: ' + (out.match(/[^>]*未定[^<]*/) || [''])[0]);
  chk(!out.includes('期間中') || !/未定[^<]*期間/.test(out), '未定に期間中/外を付けない');
  chk(!out.includes('決算の推定') && !out.includes(NOTE_EST), '未定を推定で埋めない');

  out = show('old');
  chk(out.includes('⚠️ 決算の推定 12/10(木) (期間中)') && out.includes(NOTE_EST) && !out.includes('会社'), 'kind が無い (flag OFF) → 今と同じ文面');

  const FORBID = ['買え', '売れ', '買い時', '売り時', '狙い目', 'おすすめ', '推奨', '割安', '有望', '上がる', '下がる', '仕込'];
  chk(['sched', 'und'].every(k => FORBID.every(w => !show(k).includes(w))), '売買をすすめる言葉・向きの予想が無い');

  console.log(bad ? `\n❌ ${bad} 件 NG` : '\n✅ すべて OK');
  process.exit(bad ? 1 : 0);
})();
