/**
 * 保有カードの「📘 長期」(2026-11-30・stock-checker の長期枠)。
 *
 *   node tests/pr29_long_hold_2026_11_30.test.js
 *
 * 固定すること:
 * - 押せる条件 7 つの理由の文 (正本はボット。ここは目安)
 * - 窓は建日を 0 日目に 3 営業日 (祝日を数えない)
 * - 📘 は {on, bp, sh} で持ち、買値・株数を直したら効かず LH_KEY からも消える
 * - 決済した後も LH_KEY から long_hold_on を書き出す・外すと消える
 * - 👀 に無いと押せない・外れていたら注意を出す
 */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const all = scripts.join('\n');
let bad = 0;
const chk = (ok, label) => { console.log(`  ${ok ? 'OK  ' : 'NG  '}${label}`); if (!ok) bad++; };
function grab(name) {
  const i = all.indexOf(`function ${name}(`);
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
scripts.forEach((src, i) => { try { new vm.Script(src); } catch (e) { chk(false, `inline <script> #${i} 構文エラー: ${e.message}`); } });

const store = {};
const calls = { toast: [], pub: 0, sv: 0, confirm: [] };
const sb = {
  Date, String, Number, Math, Object, Array, JSON, _pc: { payload: { holidays: ['2026-11-23'] } },
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  toast: m => calls.toast.push(m), maybeAutoPublish: () => { calls.pub++; }, sv: () => { calls.sv++; }, rHold: () => {},
  confirm: m => { calls.confirm.push(m); return true; }, KH: 'tj_h5', H: [],
  ymdJST: () => '2026-12-01',
  isShortlisted: c => (sb.__sl || []).includes(c),
};
sb.window = sb;
vm.createContext(sb);
const names = ['pcIsBiz', 'pcAddBiz', 'pcCode5', 'pcMd', 'ssConfirmedOn', '_ssHolidays', 'lhOn', 'lhEligibility', '_lhRead', '_lhWrite', '_lhKey',
               'lhStored', 'lhSet', 'lhReconcile', 'lhReconcileAll', '_lhCtx', 'lhCardHtml', 'tLH'];
vm.runInContext([constBlock('LH_MAX'), constBlock('LH_PICK_BD'), constBlock('LH_KEY'), ...names.map(grab)].join('\n'), sb);
const run = c => vm.runInContext(c, sb);
const ss = { on: '2026-11-25', bp: 1000, sh: 100 };
const mk = (o) => Object.assign({ cd: '3778', nm: 'テスト', dt: '2026-11-25', bp: 1000, sh: 100, type: 'spot', ss }, o || {});
const ctxOk = { firstMadeOn: '2026-11-20', inShortlist: true, nLong: 0, hol: ['2026-11-23'] };
const el = (h, today, ctx) => { sb.__h = h; sb.__t = today; sb.__c = ctx; return JSON.parse(run('JSON.stringify(lhEligibility(__h, __t, __c))')); };
const lhEmpty = () => Object.keys(JSON.parse(store.tj_long_holds)).length === 0;

console.log('--- 定数 ---');
chk(run('LH_MAX') === 3 && run('LH_PICK_BD') === 3 && run('LH_KEY') === 'tj_long_holds', 'LH_MAX=3 / LH_PICK_BD=3 / LH_KEY=tj_long_holds');

console.log('--- 押せる条件 (理由の文) ---');
chk(el(mk(), '2026-11-27', ctxOk).ok === true, '全部そろえば押せる');
chk(el(mk({ dt_unknown: true }), '2026-11-27', ctxOk).reasons.includes('建日が不明'), '建日が不明');
chk(el(mk({ dt: '' }), '2026-11-27', ctxOk).reasons.includes('建日が不明'), '建日が空でも不明');
chk(el(mk({ type: 'margin_long' }), '2026-11-27', ctxOk).reasons.includes('信用の建玉'), '信用の建玉');
chk(el(mk(), '2026-11-27', { ...ctxOk, firstMadeOn: null }).reasons.includes('買う前の深掘りがない'), '深掘りが無い');
chk(el(mk(), '2026-11-27', { ...ctxOk, firstMadeOn: '2026-11-26' }).reasons.includes('買う前の深掘りがない'), '買った後に作られた深掘りは数えない');
chk(el(mk(), '2026-12-01', ctxOk).reasons.includes('建日から 3 営業日を過ぎた'), '建日 11/25 → 3 営業日目は 11/30 → 12/1 は過ぎた');
chk(el(mk({ ss: undefined }), '2026-11-27', ctxOk).reasons.includes('🛡 の ✅ がない'), '🛡 の ✅ がない');
chk(el(mk({ ss: { on: '2026-11-25', bp: 999, sh: 100 } }), '2026-11-27', ctxOk).reasons.includes('🛡 の ✅ がない'), '買値が違う ✅ は無効');
chk(el(mk(), '2026-11-27', { ...ctxOk, nLong: 3 }).reasons.includes('長期は 3 社まで'), '3 社いたら押せない');
chk(el(mk(), '2026-11-27', { ...ctxOk, nLong: 2 }).ok === true, '2 社なら押せる');
chk(el(mk(), '2026-11-27', { ...ctxOk, inShortlist: false }).reasons.includes('👀 に無い'), '👀 に無い');

console.log('--- 窓は祝日を数えない ---');
// 建日 11/20 (金): 営業日は 11/24, 11/25, 11/26 (11/21-22 週末・11/23 祝日) → 3 日目 = 11/26
const c2 = { ...ctxOk, firstMadeOn: '2026-11-19' };
chk(!el(mk({ dt: '2026-11-20' }), '2026-11-26', c2).reasons.includes('建日から 3 営業日を過ぎた'), '11/20 建て → 11/26 までは窓の中 (祝日 11/23 を数えない)');
chk(el(mk({ dt: '2026-11-20' }), '2026-11-27', c2).reasons.includes('建日から 3 営業日を過ぎた'), '11/27 は過ぎた');
chk(!el(mk({ dt: '2026-11-20' }), '2026-11-20', c2).reasons.includes('建日から 3 営業日を過ぎた'), '建日の当日 (0 日目) は窓の中');

console.log('--- 📘 は買値・株数に結びつく ---');
chk(run("lhOn({bp: 1000, sh: 100, dt: '2026-11-25', lh: {on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25'}})") === '2026-11-26', '同じ買値・株数・建日なら効く');
chk(run("lhOn({bp: 990, sh: 100, dt: '2026-11-25', lh: {on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25'}})") === null, '買値を直したら効かない');
chk(run("lhOn({bp: 1000, sh: 200, dt: '2026-11-25', lh: {on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25'}})") === null, '株数が変わったら効かない');
chk(run("lhOn({bp: 1000, sh: 100, dt: '2026-11-24', lh: {on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25'}})") === null, '建日を直したら効かない');
chk(run('lhOn({bp: 1000, sh: 100})') === null, '無ければ null');

console.log('--- 保存 (LH_KEY) と書き出しの引き ---');
sb.__h = mk();
run('lhSet(__h, "2026-11-26")');
chk(JSON.parse(store.tj_long_holds)['37780|2026-11-25'] === '2026-11-26' && sb.__h.lh.on === '2026-11-26', '選ぶと LH_KEY に code5|建日 で入る');
chk(run('lhStored("37780", "2026-11-25")') === '2026-11-26', '決済の行は code5|buy_date で引ける');
chk(run('lhStored("37780", "2026-11-24")') === null, '建日が違えば引けない');
sb.__h.bp = 990;
run('lhReconcile(__h)');
chk(sb.__h.lh === undefined && JSON.parse(store.tj_long_holds)['37780|2026-11-25'] === undefined, '買値を直したら h.lh も LH_KEY も消える');
// 建日を直した → 印も LH_KEY の古い鍵も消える (決済後に引けなくなる・孤児が残るのを防ぐ)
sb.__h = mk();
run('lhSet(__h, "2026-11-26")');
sb.__h.dt = '2026-11-26';
chk(run('lhOn(__h)') === null, '建日を直したら lhOn は null');
const pub0 = calls.pub;
chk(run('lhReconcileAll([__h])') === 1 && sb.__h.lh === undefined && lhEmpty() && calls.pub === pub0 + 1, '建日の修正で h.lh と古い LH_KEY の鍵が消え、ボットに伝える');
chk(run('lhReconcileAll([__h])') === 0 && calls.pub === pub0 + 1, '何も外れなければ送らない');
sb.__h = mk();
run('lhSet(__h, "2026-11-26")'); run('lhSet(__h, null)');
chk(sb.__h.lh === undefined && lhEmpty(), '外すと消える');

console.log('--- 画面 (tLH・カード) ---');
sb.H = [mk()]; sb.__sl = ['37780']; sb.window._deepDivesData = { rows: [{ code: '37780', first_made_on: '2026-11-20' }] };
sb.ymdJST = () => '2026-11-27';
const p0 = calls.pub, s0 = calls.sv;
run('tLH(0)');
chk(sb.H[0].lh && sb.H[0].lh.on === '2026-11-27' && calls.pub === p0 + 1 && calls.sv === s0 + 1, '押せる条件で押すと付く・保存してボットに送る');
let html = run('lhCardHtml(H[0], 0)');
chk(html.includes('📘') && html.includes('外す'), '付いたカードは「外す」');
sb.__sl = [];
html = run('lhCardHtml(H[0], 0)');
chk(html.includes('👀 から外れているので、決算の深掘りが作られません'), '長期の建玉が 👀 から外れていたら注意');
const p1 = calls.pub;
run('tLH(0)');
chk(sb.H[0].lh === undefined && calls.confirm.length === 1 && calls.pub === p1 + 1, '外す前に確かめ、外したらボットに送る');
// 描画は localStorage に書かない
let writes = 0;
const origSet = sb.localStorage.setItem;
sb.localStorage.setItem = (k, v) => { writes++; origSet(k, v); };
sb.H[0].lh = { on: '2026-11-27', bp: 1, sh: 1, dt: 'x', k: 'z' };   // 外れた印があっても
run('lhCardHtml(H[0], 0)'); run('lhCardHtml(H[0], 0)');
chk(writes === 0 && sb.H[0].lh && sb.H[0].lh.k === 'z', 'カードを描いても localStorage に書かない・印を触らない');
delete sb.H[0].lh;
sb.localStorage.setItem = origSet;
const before = calls.pub;
run('tLH(0)');   // 👀 に無い → 押せない
chk(sb.H[0].lh === undefined && calls.pub === before && calls.toast.some(m => m.includes('👀 に無い')), '👀 に無いと押せない (理由を出す)');
sb.__sl = ['37780'];
html = run('lhCardHtml(H[0], 0)');
chk(html.includes('📘 長期にする'), '条件がそろえば「📘 長期にする」');
sb.H[0].type = 'margin_long';
chk(run('lhCardHtml(H[0], 0)') === '', '信用の建玉にはカードを出さない');

console.log('--- 保存の入口で外す ---');
const svAt = all.indexOf('const sv = (k, v) =>');
chk(svAt >= 0 && all.slice(svAt, svAt + 300).includes('k === KH') && all.slice(svAt, svAt + 300).includes('lhReconcileAll(v)'), 'sv(KH, H) が lhReconcileAll を通す (買値・株数・建日の修正・取込のどれでも)');
chk(!grab('lhCardHtml').includes('lhReconcile'), 'lhCardHtml は reconcile を呼ばない');

console.log('--- export ---');
const exp = grab('_buildHumanPaperTradesPayload');
chk(/long_hold_on:\s*lhOn\(h\)/.test(exp), '未決済の行に long_hold_on (効いている 📘 だけ)');
chk(/lhStored\(code5\(r\.code\), r\.buy_date\)/.test(exp), '決済の行は LH_KEY を code5|buy_date で引く');
chk(all.includes('lhCardHtml(h, i)'), '保有カードに 📘 の行');
const FORBID = ['買え', '売れ', '狙い目', 'おすすめ', '推奨', '割安', '有望', '仕込'];
const ui = grab('lhCardHtml') + grab('tLH');
chk(FORBID.every(w => !ui.includes(w)), '売買をすすめる言葉が無い');

console.log('--- 🧮 買う前の確認の 1 行 ---');
vm.runInContext(grab('lhPretradeLine'), sb);
const pl = (code5, rows, H0) => { sb._deepDivesData = rows === null ? null : { rows }; sb.H = H0 || []; sb.__cd = code5; return run('lhPretradeLine(__cd)'); };
const onH = n => Array.from({ length: n }, (_, i) => mk({ cd: String(1000 + i), lh: { on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25', k: 'k' + i } }));
const R1 = [{ code: '37780', first_made_on: '2026-11-12' }];
chk(pl('37780', R1, onH(1)) === '📘 深掘り: あり (11/12) — 買ったら 3 営業日以内に長期にできます (長期 1/3)', 'あり: 日付 M/D と 長期 1/3');
chk(pl('37780', [{ code: '99990', first_made_on: '2026-11-12' }], []) === '📘 深掘り: なし — このままだと長期にはできません (👀 に入れると、上位 800 社なら翌朝に深掘りができます)', 'なし: 行が無い');
chk(pl('37780', [{ code: '37780', first_made_on: '' }], []).startsWith('📘 深掘り: なし'), 'なし: first_made_on が空');
chk(pl('37780', null, []).startsWith('📘 深掘り: なし'), 'なし: deep_dives 未読み込み (fail-closed)');
chk(pl('37780', R1, onH(3)) === '📘 深掘り: あり (11/12) — 買ったら 3 営業日以内に長期にできます (長期 3/3・空きなし)', '上限: 長期 3/3・空きなし');
chk(FORBID.every(w => !pl('37780', R1, []).includes(w)), '売買をすすめる言葉が無い (🧮)');
chk(/lhPretradeLine\(code5\)/.test(grab('renderPretrade')), 'renderPretrade が 1 行を出す');

console.log('--- AI の売買の目安 v2 ---');
vm.runInContext([constBlock('RULE_STOP_PCT'), constBlock('RULE_TIME_STOP_BD'), grab('aiWeekdaysBetween'), grab('aiRuleLines')].join('\n'), sb);
chk(/const AI_GUIDANCE_VERSION = 'v2';/.test(all), '版 v2');
const princ2 = all.slice(all.indexOf('const AI_GUIDANCE_PRINCIPLES'), all.indexOf('const AI_GUIDANCE_SYSTEM'));
const sys2 = all.slice(all.indexOf('const AI_GUIDANCE_SYSTEM'), all.indexOf('const AI_EXIT_SCHEMA'));
const pr1 = princ2.split('\n').find(l => l.startsWith("  '[1]")) || '';
const pr4 = princ2.split('\n').find(l => l.startsWith("  '[4]")) || '';
chk(pr1.includes('前日の終値') && pr1.includes('下回ったら') && pr1.includes('「損切り」') && pr1.includes('場中に触れただけ') && pr1.includes('保険') && pr1.includes('−12%') && pr1.includes('100%'), '[1] 前日の終値で −8%・保険 −12%・合計 100%');
chk(pr4.includes('10 営業日') && pr4.includes('📘 長期') && pr4.includes('期限で撤退を考えず') && pr4.includes('増収増益が続いているか'), '[4] スイングは 10 営業日・📘 長期は決算の事実と値段の線');
chk(sys2.includes('(📘 長期の建玉は除く)'), '指示文の「保有は数日〜数週間」に長期を除く');
const lhHold = { cd: '3778', sh: 100, bp: 1000, dt: '2026-11-02', type: 'spot', lh: { on: '2026-11-04', bp: 1000, sh: 100, dt: '2026-11-02', k: 'k' } };
sb.__l = lhHold; sb.__s = Object.assign({}, lhHold, { lh: undefined });
const rl = run("aiRuleLines(__l, 1010, '2026-11-30')"), rs = run("aiRuleLines(__s, 1010, '2026-11-30')");
chk(rl.heldBd === null && !rl.states.some(s => s.key === 'time'), '📘 長期は保有日数の線 (heldBd・⏰) を出さない');
chk(rs.heldBd > 10 && rs.states.some(s => s.key === 'time'), 'スイングは保有日数の線 (⏰) が残る');
chk(rl.stop === 920 && rl.r1 === 1080, '長期でも値段の線 (−8%・+1R) は同じ');

console.log('--- 損切りは前日の終値で決める (STATUS §4-27 ④) ---');
vm.runInContext(grab('aiLastClose') + grab('aiRuleConflict'), sb);
const sw = { cd: '3778', sh: 100, bp: 1000, dt: '2026-11-25', type: 'spot' };
sb.__w = sw;
const st1 = run("aiRuleLines(__w, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})").states;
chk(st1[0].key === 'stop' && st1[0].label.includes('前日の終値 (11/27)') && st1[0].label.includes('ルールでは損切り'), '終値が線の下 → 🛑 (終値の日付つき)');
const st2 = run("aiRuleLines(__w, 900, '2026-11-30', {c: 950, as_of: '2026-11-27'})").states;
chk(st2.length === 1 && st2[0].key === 'intraday' && st2[0].label.includes('場中の値は −8% の線の下') && !st2[0].label.includes('🛑'), '終値は線の上・現値は下 → 中立の 1 行 (🛑 にしない)');
const st3 = run("aiRuleLines(__w, 900, '2026-11-30')").states;
chk(st3.length === 1 && st3[0].key === 'intraday', '終値なし → 中立の 1 行');
sb.__w2 = Object.assign({}, sw, { sl: 970 });
chk(run("aiRuleLines(__w2, 960, '2026-11-30', {c: 965, as_of: '2026-11-27'})").states[0].key === 'sl', '自分の損切りも終値で 🛑');
chk(run("aiRuleLines(__w2, 960, '2026-11-30', {c: 990, as_of: '2026-11-27'})").states[0].key === 'intraday', '自分の損切り: 終値が上なら中立');
sb.__b = Object.assign({}, sw, { dt: '2026-11-30' });
const stB = run("aiRuleLines(__b, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})");
chk(stB.states.length === 1 && stB.states[0].key === 'intraday' && !stB.states[0].label.includes('🛑'), '建日より前の終値 → 🛑 にしない (中立)');
chk(run("aiRuleConflict('継続', " + JSON.stringify({ states: stB.states }) + ")") === '', '建日より前の終値では「継続」を ⚠️ にしない (損切りを強制しない)');
chk(run("aiRuleLines(__b, 900, '2026-11-30', {c: 910, as_of: '2026-11-30'})").states[0].key === 'stop', '建日と同じ日の終値 → 🛑');
chk(run("aiRuleLines(__w, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})").states[0].key === 'stop', '建日より後の終値 → 🛑 (これまでどおり)');
sb.__u = Object.assign({}, sw, { dt_unknown: true });
chk(run("aiRuleLines(__u, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})").states[0].key === 'intraday', '建日が不明 → 終値は使えず中立');
chk(run("aiRuleConflict('継続', {states: [{key: 'intraday'}]})") === '', '中立の状態では「継続」を ⚠️ にしない');
chk(run("aiRuleConflict('継続', {states: [{key: 'stop'}]})").startsWith('⚠️'), '🛑 なら「継続」は ⚠️');
sb._pc = { payload: { as_of: '2026-11-27', stocks: { '37780': { c: 910 } } } };
const lc = run("aiLastClose({cd: '3778'})");
chk(lc && lc.c === 910 && lc.as_of === '2026-11-27', 'aiLastClose は読み込み済みの pretrade から終値を読む');
chk(run("aiLastClose({cd: '9999'})") === null, '銘柄が無ければ null');
sb._pc = null;
chk(run("aiLastClose({cd: '3778'})") === null, '未読み込みなら null (取りに行かない)');
chk(princ2.includes('場中の値は') && /ルールの状態が「場中の値は/.test(princ2), '指示文: 中立の状態は損切りと決めつけない');

console.log(bad ? `\nRESULT: ${bad} NG` : '\nRESULT: OK');
process.exit(bad ? 1 : 0);
