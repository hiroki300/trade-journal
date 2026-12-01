/**
 * 保有カードの「📘 長期」(2026-11-30・stock-checker の長期枠)。
 *
 *   node tests/pr29_long_hold_2026_11_30.test.js
 *
 * 固定すること:
 * - 押せる条件 7 つの理由の文 (正本はボット。ここは目安)
 * - 「買う前の深掘り」はボット (long_hold.made_before_entry) と同じ: first_made_at (時刻) が建日の 9:00 (JST) より前。
 *   時刻で比べる。first_made_at が無ければ first_made_on < 建日。どちらも無ければ「無い」(2026-12-01)
 * - 深掘りの行は 5 桁のコードで先に探す (保有カードと 🧮 で同じ関数)
 * - 窓は建日を 0 日目に 3 営業日 (祝日を数えない)。3 営業日目の後の休みの日もまだ選べる (ボットと同じ)
 * - 📘 は {on, bp, sh, dt} で持ち、買値・株数・建日を直したら効かず LH_KEY からも消え、トーストで知らせる
 * - 決済した後も LH_KEY から long_hold_on を書き出す (現物の行だけ・1 年を超えても外さない)。バックアップに入れて戻す
 * - 👀 に無いと押せない・外れていたら注意を出す・形の崩れた建日でも保有タブが落ちない
 * - 自動公開は 1 本ずつ・操作を終えた後の中身で (📘 が外れた保存 + 呼び出し元 = 1 回)
 * - AI に 📘 長期かと前日の終値 (不明なら「不明」) を渡す。終値と祝日は 💱 を開く前でも端末の控えから読む
 */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const all = scripts.join('\n');
let bad = 0;
const chk = (ok, label) => { console.log(`  ${ok ? 'OK  ' : 'NG  '}${label}`); if (!ok) bad++; };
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
// const name = (...) => { ... };  (sv・ld)
const constArrow = name => {
  const i = all.indexOf('const ' + name + ' =');
  if (i < 0) throw new Error(name + ' not found');
  let d = 0, k = all.indexOf('{', i);
  for (; k < all.length; k++) { if (all[k] === '{') d++; else if (all[k] === '}') { d--; if (!d) break; } }
  return all.slice(i, k + 2);
};
const tick = (ms = 15) => new Promise(r => setTimeout(r, ms));
// 続けて組んだタイマーを待つ (Windows のタイマーは 15 ms ほどの刻みなので、決め打ちの短い待ちは順番が入れ替わる)
const until = async (fn, ms = 2000) => { const end = Date.now() + ms; while (!fn() && Date.now() < end) await tick(5); };
const FORBID = ['買え', '売れ', '狙い目', 'おすすめ', '推奨', '割安', '有望', '仕込'];
scripts.forEach((src, i) => { try { new vm.Script(src); } catch (e) { chk(false, `inline <script> #${i} 構文エラー: ${e.message}`); } });

// ── 箱 1: 📘 の関数 (保存・公開・トーストは記録するだけ) ──
const store = {};
const calls = { toast: [], pub: 0, sv: 0, confirm: [], delays: [] };
const toastEl = { on: false, classList: { contains: c => c === 'on' && toastEl.on } };
const sb = {
  Date, String, Number, Math, Object, Array, JSON, Set, _pc: { payload: { holidays: ['2026-11-23'] } },
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  toast: m => calls.toast.push(m), maybeAutoPublish: () => { calls.pub++; }, sv: () => { calls.sv++; }, rHold: () => {},
  confirm: m => { calls.confirm.push(m); return true; }, KH: 'tj_h5', H: [],
  ymdJST: () => '2026-12-01',
  isShortlisted: c => (sb.__sl || []).includes(c),
  setTimeout: (fn, ms) => { calls.delays.push(ms || 0); return setTimeout(fn, 0); },
  document: { getElementById: id => (id === 'toast' ? toastEl : null) },
};
sb.window = sb;
vm.createContext(sb);
const names = ['pcIsBiz', 'pcAddBiz', 'pcCode5', 'pcMd', '_jstShort', 'ssConfirmedOn', '_pcPayload', '_ssHolidays', 'lhOn', '_isYmd',
               '_lhDives', 'lhDiveRow', 'lhDiveDay', 'lhDiveBefore', 'lhPickWindow', 'lhEligibility', '_lhRead', '_lhWrite', '_lhKey',
               'lhStored', 'lhSet', 'lhReconcile', 'lhReconcileAll', 'lhToastDropped', '_lhCtx', 'lhCardHtml', 'tLH', 'lhPretradeLine'];
vm.runInContext([constBlock('LH_MAX'), constBlock('LH_PICK_BD'), constBlock('LH_KEY'), constBlock('PC_CACHE_KEY'), ...names.map(n => grab(n))].join('\n'), sb);
const run = c => vm.runInContext(c, sb);
const J = c => JSON.parse(run('JSON.stringify(' + c + ')'));
const ss = { on: '2026-11-25', bp: 1000, sh: 100 };
const mk = (o) => Object.assign({ cd: '3778', nm: 'テスト', dt: '2026-11-25', bp: 1000, sh: 100, type: 'spot', ss }, o || {});
const ROW = { code: '37780', first_made_on: '2026-11-20' };
const ctxOk = { divesOk: true, diveRow: ROW, inShortlist: true, nLong: 0, hol: ['2026-11-23'] };
const el = (h, today, ctx) => { sb.__h = h; sb.__t = today; sb.__c = ctx; return J('lhEligibility(__h, __t, __c)'); };
const lhEmpty = () => Object.keys(JSON.parse(store.tj_long_holds)).length === 0;
const before = (row, entry) => { sb.__r = row; sb.__e = entry; return run('lhDiveBefore(__r, __e)'); };

(async () => {
  console.log('--- 定数 ---');
  chk(run('LH_MAX') === 3 && run('LH_PICK_BD') === 3 && run('LH_KEY') === 'tj_long_holds', 'LH_MAX=3 / LH_PICK_BD=3 / LH_KEY=tj_long_holds');

  console.log('--- 押せる条件 (理由の文) ---');
  chk(el(mk(), '2026-11-27', ctxOk).ok === true, '全部そろえば押せる');
  chk(el(mk({ dt_unknown: true }), '2026-11-27', ctxOk).reasons.includes('建日が不明'), '建日が不明');
  chk(el(mk({ dt: '' }), '2026-11-27', ctxOk).reasons.includes('建日が不明'), '建日が空でも不明');
  chk(el(mk({ type: 'margin' }), '2026-11-27', ctxOk).reasons.includes('信用の建玉'), '信用の建玉');
  chk(el(mk(), '2026-11-27', { ...ctxOk, diveRow: null }).reasons.includes('買う前の深掘りがない'), '深掘りが無い');
  chk(el(mk(), '2026-11-27', { ...ctxOk, diveRow: { code: '37780', first_made_on: '2026-11-26' } }).reasons.includes('買う前の深掘りがない'), '買った後に作られた深掘りは数えない');
  const noData = el(mk(), '2026-11-27', { ...ctxOk, divesOk: false, diveRow: null });
  chk(noData.reasons.includes('深掘りのデータを読めず') && !noData.reasons.includes('買う前の深掘りがない'), 'deep_dives.json を読めないときは「読めず」(「無い」と言わない)');
  chk(el(mk(), '2026-12-01', ctxOk).reasons.includes('建日から 3 営業日を過ぎた'), '建日 11/25 → 3 営業日目は 11/30 → 12/1 は過ぎた');
  chk(el(mk({ ss: undefined }), '2026-11-27', ctxOk).reasons.includes('🛡 の ✅ がない'), '🛡 の ✅ がない');
  chk(el(mk({ ss: { on: '2026-11-25', bp: 999, sh: 100 } }), '2026-11-27', ctxOk).reasons.includes('🛡 の ✅ がない'), '買値が違う ✅ は無効');
  chk(el(mk(), '2026-11-27', { ...ctxOk, nLong: 3 }).reasons.includes('長期は 3 社まで'), '3 社いたら押せない');
  chk(el(mk(), '2026-11-27', { ...ctxOk, nLong: 2 }).ok === true, '2 社なら押せる');
  chk(el(mk(), '2026-11-27', { ...ctxOk, inShortlist: false }).reasons.includes('👀 に無い'), '👀 に無い');

  console.log('--- 形の崩れた建日 (取込の読み違い) は「建日が不明」・保有タブを落とさない ---');
  for (const badDt of ['2026-11-5', '2026/11/25', '2026-13-01']) {
    chk(el(mk({ dt: badDt }), '2026-11-27', ctxOk).reasons.includes('建日が不明'), `建日 ${badDt} → 建日が不明`);
    sb.H = [mk({ dt: badDt })]; sb.__sl = ['37780']; sb._deepDivesData = { rows: [ROW] }; sb.ymdJST = () => '2026-11-27';
    let html = null, err = null;
    try { html = run('lhCardHtml(H[0], 0)'); } catch (e) { err = e; }
    chk(!err && html.includes('建日が不明なので選べません'), `建日 ${badDt} でもカードを描ける (1 行で「建日が不明」)` + (err ? ' — ' + err.message : ''));
  }

  console.log('--- 買う前の深掘り (first_made_at の時刻と建日の 9:00 を時刻で比べる) ---');
  const AT = t => ({ code: '37780', first_made_on: t.slice(0, 10), first_made_at: t });
  chk(before(AT('2026-12-03T05:44+09:00'), '2026-12-03') === true, '建日の朝 05:44 の深掘り → 買う前');
  chk(before(AT('2026-12-03T09:00+09:00'), '2026-12-03') === false, 'ちょうど 9:00 → 買う前ではない');
  chk(before(AT('2026-12-03T09:30+09:00'), '2026-12-03') === false, '9:30 → 買う前ではない');
  chk(before(AT('2026-12-02T22:10+09:00'), '2026-12-03') === true, '前の晩 22:10 → 買う前');
  chk(before({ code: '37780', first_made_on: '2026-12-02', first_made_at: '2026-12-02T20:44:00Z' }, '2026-12-03') === true,
      'UTC の書き方 (12/2 20:44Z = 12/3 05:44 JST) でも時刻で比べる');
  chk(before({ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T00:30:00Z' }, '2026-12-03') === false,
      '12/3 00:30Z = 09:30 JST は買う前ではない (文字列で比べると取り違える)');
  chk(before({ code: '37780', first_made_on: '2026-12-02', first_made_at: null }, '2026-12-03') === true, 'first_made_at が無ければ日付だけ: 12/2 < 12/3 → 買う前');
  chk(before({ code: '37780', first_made_on: '2026-12-03', first_made_at: null }, '2026-12-03') === false, 'first_made_at が無く同じ日 → 買う前ではない (これまでどおり)');
  chk(before({ code: '37780', first_made_on: null, first_made_at: null }, '2026-12-03') === false, 'どちらも無い → 買う前ではない');
  chk(el(mk({ dt: '2026-12-03', ss: { on: '2026-12-03', bp: 1000, sh: 100 } }), '2026-12-03', { ...ctxOk, diveRow: { code: '37780', first_made_on: null, first_made_at: null } })
        .reasons.includes('買う前の深掘りがない'), 'どちらも無い行 → 「買う前の深掘りがない」');
  // 深掘りが出た朝 (05:44) に買った建玉は、その日のうちに 📘 にできる (P10)
  sb.H = [mk({ dt: '2026-12-03', ss: { on: '2026-12-03', bp: 1000, sh: 100 } })]; sb.__sl = ['37780'];
  sb._deepDivesData = { rows: [{ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T05:44+09:00' }] };
  chk(J("lhEligibility(H[0], '2026-12-03', _lhCtx(H[0]))").ok === true, '05:44 の深掘り・同じ日の買い → 保有カードで押せる');
  sb._deepDivesData = { rows: [{ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T10:30+09:00' }] };
  chk(J("lhEligibility(H[0], '2026-12-03', _lhCtx(H[0]))").reasons.includes('買う前の深掘りがない'), '10:30 の深掘り・同じ日の買い → 買う前の深掘りがない');

  console.log('--- 深掘りの行は 5 桁のコードで先に探す (保有カードと 🧮 で同じ関数) ---');
  const PREF = [{ code: '25935', first_made_on: '2026-11-01' }, { code: '25930', first_made_on: '2026-11-20' }];
  sb.__rows = PREF;
  chk(run("lhDiveRow('2593', __rows).code") === '25930', '2593 → 25930 (優先株 25935 を先に拾わない)');
  chk(run("lhDiveRow('25935', __rows).code") === '25935', '25935 → 25935');
  sb.__rows = [{ code: '25935', first_made_on: '2026-11-01' }];
  chk(run("lhDiveRow('2593', __rows).code") === '25935', '5 桁で無ければ 4 桁の頭で探す');
  sb.__rows = [{ code: '3778', first_made_on: '2026-11-01' }];
  chk(run("lhDiveRow('37780', __rows).code") === '3778', '行が 4 桁でも 5 桁にそろえて見つける');
  chk(run("lhDiveRow('', __rows)") === null && run("lhDiveRow('9999', __rows)") === null, 'コードが空・行が無ければ null');
  chk(grab('_lhCtx').includes('lhDiveRow(') && grab('lhPretradeLine').includes('lhDiveRow(') &&
      grab('lhPretradeLine').includes('lhDiveBefore(') && grab('lhEligibility').includes('lhDiveBefore('), '保有カードと 🧮 は同じ行の関数・同じ「買う前」の関数を使う');

  console.log('--- 窓は祝日を数えない・3 営業日目の後の休みの日もまだ選べる ---');
  // 建日 11/20 (金): 営業日は 11/24, 11/25, 11/26 (11/21-22 週末・11/23 祝日) → 3 日目 = 11/26
  const c2 = { ...ctxOk, diveRow: { code: '37780', first_made_on: '2026-11-19' } };
  chk(!el(mk({ dt: '2026-11-20' }), '2026-11-26', c2).reasons.includes('建日から 3 営業日を過ぎた'), '11/20 建て → 11/26 までは窓の中 (祝日 11/23 を数えない)');
  chk(el(mk({ dt: '2026-11-20' }), '2026-11-27', c2).reasons.includes('建日から 3 営業日を過ぎた'), '11/27 は過ぎた');
  chk(!el(mk({ dt: '2026-11-20' }), '2026-11-20', c2).reasons.includes('建日から 3 営業日を過ぎた'), '建日の当日 (0 日目) は窓の中');
  // 建日 11/24 (火): 3 営業日目は 11/27 (金)。土曜 11/28 の選びはボットの数え (営業日 3) で通る → PWA も通す
  const c3 = { ...ctxOk, diveRow: { code: '37780', first_made_on: '2026-11-19' }, hol: [] };
  chk(!el(mk({ dt: '2026-11-24' }), '2026-11-28', c3).reasons.includes('建日から 3 営業日を過ぎた'), '11/24 建て → 土曜 11/28 はまだ選べる (ボットと同じ)');
  chk(!el(mk({ dt: '2026-11-24' }), '2026-11-29', c3).reasons.includes('建日から 3 営業日を過ぎた'), '日曜 11/29 もまだ選べる');
  chk(el(mk({ dt: '2026-11-24' }), '2026-11-30', c3).reasons.includes('建日から 3 営業日を過ぎた'), '月曜 11/30 (4 営業日目) は過ぎた');
  const w = J("lhPickWindow('2026-11-24', '2026-11-25', [])");
  chk(w.last === '2026-11-27' && w.end === '2026-11-30' && w.open && w.left === 2, '選べる期間: 〜11/27・11/25 から見て あと 2 営業日');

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

  console.log('--- 効いている印は保存のたびに LH_KEY へ書き直す (バックアップから戻した保有・コードを直した保有) ---');
  store.tj_long_holds = '{}';
  sb.__h = mk(); sb.__h.lh = { on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25', k: '37780|2026-11-25' };   // バックアップから戻した保有 (LH_KEY は空)
  chk(run('lhReconcileAll([__h])') === 0 && JSON.parse(store.tj_long_holds)['37780|2026-11-25'] === '2026-11-26', '戻した保有の印を LH_KEY に書き直す (決済の後に引ける)');
  sb.__h.cd = '3779';   // 証券コードを直した (renameStockCode は h.lh をそのまま運ぶ)
  run('lhReconcileAll([__h])');
  const lk = JSON.parse(store.tj_long_holds);
  chk(lk['37790|2026-11-25'] === '2026-11-26' && !('37780|2026-11-25' in lk) && sb.__h.lh.k === '37790|2026-11-25', 'コードを直したら新しい鍵に移し、古い鍵は消す');

  console.log('--- 📘 が外れたらトーストで知らせる (呼び出し元のトーストを消さない) ---');
  calls.toast.length = 0; calls.delays.length = 0; toastEl.on = false;
  sb.__h = mk(); run('lhSet(__h, "2026-11-26")'); sb.__h.sh = 200;
  run('lhReconcileAll([__h])');
  chk(calls.toast.length === 0, 'その場では出さない (呼び出し元のトーストの後に出す)');
  await until(() => calls.toast.length);
  chk(calls.toast.includes('📘 テスト: 長期の印を外しました (買値・株数・建日が変わったため)') && !calls.delays.includes(2700),
      '「📘 長期の印を外しました (買値・株数・建日が変わったため)」(ほかのトーストが無ければすぐ)');
  calls.toast.length = 0; calls.delays.length = 0; toastEl.on = true;   // 呼び出し元のトースト (「取得日を直しました」など) が出ている
  sb.__h = mk(); run('lhSet(__h, "2026-11-26")'); sb.__h.bp = 1010;
  run('lhReconcileAll([__h])');
  await until(() => calls.toast.length);
  chk(calls.delays.includes(2700) && calls.toast.some(m => m.includes('長期の印を外しました')), '前のトーストが出ていれば、消えてから (2.7 秒後に) 出す');
  toastEl.on = false;

  console.log('--- 画面 (tLH・カード) ---');
  sb.H = [mk()]; sb.__sl = ['37780']; sb._deepDivesData = { generated_at: '2026-11-27T05:50+09:00', rows: [{ code: '37780', first_made_on: '2026-11-20' }] };
  sb.ymdJST = () => '2026-11-27';
  let html = run('lhCardHtml(H[0], 0)');
  chk(html.includes('📘 長期にする') && html.includes('条件はそろっています'), '条件がそろえば「📘 長期にする」');
  chk(html.includes('深掘り 11/20 (買う前)') && html.includes('選べるのは 〜11/30(月) まで (あと 1 営業日)') && html.includes('長期 0/3'),
      'カードに深掘りの日・選べる期限 (〜M/D まで・あと N 営業日)・長期の数');
  chk(html.includes('(ボットのスイッチを入れた日から'), '「10 日の ⏰ は出ません」に (ボットのスイッチを入れた日から) を添える');
  const p0 = calls.pub, s0 = calls.sv;
  run('tLH(0)');
  chk(sb.H[0].lh && sb.H[0].lh.on === '2026-11-27' && calls.pub === p0 + 1 && calls.sv === s0 + 1, '押せる条件で押すと付く・保存してボットに送る');
  html = run('lhCardHtml(H[0], 0)');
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
  const before0 = calls.pub;
  run('tLH(0)');   // 👀 に無い → 押せない
  chk(sb.H[0].lh === undefined && calls.pub === before0 && calls.toast.some(m => m.includes('👀 に無い')), '👀 に無いと押せない (理由を出す)');
  html = run('lhCardHtml(H[0], 0)');
  chk(html.includes('今は選べません: 👀 に無い') && html.includes('選べるのは 〜11/30(月) まで'), '選べないときも理由と期限を出す');
  sb.__sl = ['37780'];
  sb.ymdJST = () => '2026-11-30';
  chk(run('lhCardHtml(H[0], 0)').includes('(今日まで)'), '3 営業日目の当日は「今日まで」');
  sb.H = [mk({ dt: '2026-11-24', ss: { on: '2026-11-24', bp: 1000, sh: 100 } })]; sb._pc = { payload: { holidays: [] } };
  sb.ymdJST = () => '2026-11-28';
  html = run('lhCardHtml(H[0], 0)');
  chk(html.includes('(次の営業日の前まで)') && html.includes('📘 長期にする'), '3 営業日目 (11/27 金) の後の土曜: まだ押せる・「次の営業日の前まで」');
  sb._pc = { payload: { holidays: ['2026-11-23'] } };
  // 選べる期間を過ぎた・建日が不明なら 1 行だけ
  sb.H = [mk({ dt: '2026-11-02' })]; sb.ymdJST = () => '2026-11-27';
  html = run('lhCardHtml(H[0], 0)');
  chk(html.includes('📘 長期枠: 選べる期間 (建日から 3 営業日) を過ぎました') && !html.includes('今は選べません') && !html.includes('⏰'),
      '期間を過ぎた建玉は 1 行だけ (理由の一覧・注記を並べない)');
  sb.H = [mk({ dt_unknown: true })];
  chk(run('lhCardHtml(H[0], 0)').includes('建日が不明なので選べません'), '建日が不明 (保有スクショの取込) も 1 行だけ');
  // deep_dives.json を読めていない
  sb.H = [mk()]; sb._deepDivesData = null;
  html = run('lhCardHtml(H[0], 0)');
  chk(html.includes('深掘りのデータを読めず') && !html.includes('買う前の深掘りがない'), 'deep_dives.json を読めないとき、カードは「深掘りのデータを読めず」');
  sb.H[0].type = 'margin';
  chk(run('lhCardHtml(H[0], 0)') === '', '信用の建玉にはカードを出さない');
  sb._deepDivesData = { rows: [{ code: '37780', first_made_on: '2026-11-20' }] };

  console.log('--- 保存の入口で外す ---');
  const svAt = all.indexOf('const sv = (k, v) =>');
  chk(svAt >= 0 && all.slice(svAt, svAt + 300).includes('k === KH') && all.slice(svAt, svAt + 300).includes('lhReconcileAll(v)'), 'sv(KH, H) が lhReconcileAll を通す (買値・株数・建日の修正・取込のどれでも)');
  chk(!grab('lhCardHtml').includes('lhReconcile'), 'lhCardHtml は reconcile を呼ばない');

  console.log('--- export (文) ---');
  const exp = grab('_buildHumanPaperTradesPayload');
  chk(/long_hold_on:\s*lhOn\(h\)/.test(exp), '未決済の行に long_hold_on (効いている 📘 だけ)');
  chk(/lhStored\(code5\(r\.code\), r\.buy_date\)/.test(exp) && /\(r\.type \|\| 'spot'\) === 'spot'/.test(exp), '決済の行は LH_KEY を code5|buy_date で引く (現物の行だけ)');
  chk(all.includes('lhCardHtml(h, i)'), '保有カードに 📘 の行');
  const ui = grab('lhCardHtml') + grab('tLH');
  chk(FORBID.every(w => !ui.includes(w)), '売買をすすめる言葉が無い');

  console.log('--- 🧮 買う前の確認の 1 行 ---');
  const pl = (code5, rows, H0, day, extra) => {
    sb._deepDivesData = rows === null ? null : Object.assign({ rows }, extra || {}); sb.H = H0 || []; sb.__cd = code5; sb.__day = day || null;
    return run('lhPretradeLine(__cd, __day)');
  };
  const onH = n => Array.from({ length: n }, (_, i) => mk({ cd: String(1000 + i), lh: { on: '2026-11-26', bp: 1000, sh: 100, dt: '2026-11-25', k: 'k' + i } }));
  const R1 = [{ code: '37780', first_made_on: '2026-11-12' }];
  chk(pl('37780', R1, onH(1)) === '📘 深掘り: あり (11/12) — 買ったら 3 営業日以内に、現物・🛡 の ✅・👀 がそろえば長期にできます (長期 1/3)', 'あり: 日付 M/D と条件と 長期 1/3');
  chk(pl('37780', R1, onH(3)) === '📘 深掘り: あり (11/12) — 長期は 3/3 で空きなし', '上限: 「長期は 3/3 で空きなし」(「長期にできます」と書かない)');
  const none = pl('37780', [{ code: '99990', first_made_on: '2026-11-12' }], [], null, { generated_at: '2026-11-27T05:50+09:00' });
  chk(none.startsWith('📘 深掘り: なし — このままでは長期にできません') && none.includes('👀 は 💡 発掘タブの候補カードから入れ、入れたら ☁️ 公開します') &&
      none.includes('決算短信') && none.includes('上位 800 社') && none.includes('(深掘りのデータは 11/27 05:50 時点)'),
      'なし: 👀 の入れ方 (発掘タブの候補カード → ☁️ 公開)・短信が要る (上位 800 社)・データの時点');
  const yet = pl('37780', [{ code: '37780', first_made_on: null, first_made_at: null, waiting: 'まだ作っていない (翌晩に作る)' }], []);
  chk(yet.startsWith('📘 深掘り: まだ無し (👀 には入っています: まだ作っていない (翌晩に作る))'), 'まだ無し: 👀 には入っていて深掘りを待っている');
  const nodata = pl('37780', null, []);
  chk(nodata.includes('深掘りのデータを読めず') && !nodata.includes('なし —'), '読めず: deep_dives 未読み込みを「なし」と言わない');
  const D0544 = [{ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T05:44+09:00' }];
  chk(pl('37780', D0544, [], '2026-12-03').startsWith('📘 深掘り: あり (12/3) — 買ったら'), '今朝 05:44 の深掘り・今日買う → あり (保有カードと同じ答え)');
  const D1030 = [{ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T10:30+09:00' }];
  chk(pl('37780', D1030, [], '2026-12-03') === '📘 深掘り: あり (12/3 10:30) — ただし 12/3 の寄り付き (9:00) より後にできたので、12/3 に買うと「買う前の深掘り」になりません',
      '今日 10:30 の深掘り・今日買う → 今日の買いは数えないと書く');
  chk(pl('37780', D1030, [], '2026-12-04').startsWith('📘 深掘り: あり (12/3) — 買ったら'), '同じ深掘りで翌日に買う → あり');
  chk([pl('37780', R1, []), none, yet, nodata, pl('37780', D1030, [], '2026-12-03')].every(s => FORBID.every(w => !s.includes(w))), '売買をすすめる言葉が無い (🧮)');
  chk(/lhPretradeLine\(code5, buyDate\)/.test(grab('renderPretrade')), 'renderPretrade が買う日 (buyDate) を渡して 1 行を出す');

  console.log('--- 🧮 の画面 (renderPretrade・あり / 空きなし) ---');
  const els3 = {};
  const elem3 = id => (els3[id] = els3[id] || { innerHTML: '', value: '', placeholder: '' });
  const sb3 = { console, JSON, String, Number, Array, Object, Math, Set, Date, document: { getElementById: elem3 }, window: {}, ymdJST: () => '2026-12-03', H: [] };
  vm.createContext(sb3);
  vm.runInContext([constBlock('PC_DEFAULT_RULES'), 'let _pc = null;', grab('_escape'), grab('_num'), grab('_marketScheduleHtml'),
    grab('pcTick'), grab('pcToward'), grab('pcCode5'), grab('pcIsBiz'), grab('pcAddBiz'), grab('pcYen'), grab('pcMd'), grab('pcRangeBucket'),
    grab('pcPlan'), grab('_pcErrText'), grab('lhOn'), grab('_jstShort'), grab('_lhDives'), grab('lhDiveRow'), grab('lhDiveDay'),
    grab('lhDiveBefore'), grab('lhPretradeLine'), 'const LH_MAX = 3;', grab('renderPretrade')].join('\n'), sb3);
  const RULES = { capital_jpy: 2500000, risk_per_trade_pct: 0.015, stop_loss_pct: 0.08, safety_stop_pct: 0.12,
    target_rr: 2, breakeven_trigger_rr: 1, time_stop_days: 10, max_positions: 5, max_position_pct: 0.4, max_total_exposure_pct: 1.0, lot_size: 100 };
  sb3.__pay = { as_of: '2026-12-02', rules: RULES, holidays: [], stocks: { '37780': { n: 'さくらインターネット', s: '情報・通信業', c: 2850, r: 3.2 } }, facts: {} };
  vm.runInContext('_pc = { payload: __pay }', sb3);
  sb3.window._deepDivesData = { generated_at: '2026-12-03T05:50+09:00', rows: D0544 };
  elem3('pcCode').value = '3778'; elem3('pcDate').value = '2026-12-03';
  vm.runInContext('renderPretrade()', sb3);
  chk(elem3('pcOut').innerHTML.includes('📘 深掘り: あり (12/3) — 買ったら 3 営業日以内に、現物・🛡 の ✅・👀 がそろえば長期にできます (長期 0/3)'), '画面: あり (長期 0/3)');
  sb3.H = onH(3);
  vm.runInContext('renderPretrade()', sb3);
  chk(elem3('pcOut').innerHTML.includes('📘 深掘り: あり (12/3) — 長期は 3/3 で空きなし'), '画面: 空きなし');
  sb3.H = []; sb3.window._deepDivesData = { rows: D1030 };
  vm.runInContext('renderPretrade()', sb3);
  chk(elem3('pcOut').innerHTML.includes('より後にできたので、12/3 に買うと'), '画面: 買う日 (pcDate 12/3) の 9:00 より後の深掘りは数えない');
  elem3('pcDate').value = '2026-12-04';
  vm.runInContext('renderPretrade()', sb3);
  chk(elem3('pcOut').innerHTML.includes('📘 深掘り: あり (12/3) — 買ったら'), '画面: 買う日を 12/4 にすれば あり');

  console.log('--- AI の売買の目安 v2 ---');
  vm.runInContext([constBlock('RULE_STOP_PCT'), constBlock('RULE_TIME_STOP_BD'), grab('aiWeekdaysBetween'), grab('aiRuleLines'),
                   grab('aiLastClose'), grab('aiRuleConflict'), grab('typeLabel'), grab('_escape'), grab('aiLongHoldNote'), grab('aiCloseText'),
                   grab('aiExitPrompt'), grab('aiReviewPrompt'), grab('aiRuleBoxHTML')].join('\n'), sb);
  chk(/const AI_GUIDANCE_VERSION = 'v2';/.test(all), '版 v2');
  const princ2 = all.slice(all.indexOf('const AI_GUIDANCE_PRINCIPLES'), all.indexOf('const AI_GUIDANCE_SYSTEM'));
  const sys2 = all.slice(all.indexOf('const AI_GUIDANCE_SYSTEM'), all.indexOf('const AI_EXIT_SCHEMA'));
  const pr1 = princ2.split('\n').find(l => l.startsWith("  '[1]")) || '';
  const pr4 = princ2.split('\n').find(l => l.startsWith("  '[4]")) || '';
  chk(pr1.includes('前日の終値') && pr1.includes('下回ったら') && pr1.includes('「損切り」') && pr1.includes('場中に触れただけ') && pr1.includes('保険') && pr1.includes('−12%') && pr1.includes('100%'), '[1] 前日の終値で −8%・保険 −12%・合計 100%');
  chk(pr4.includes('10 営業日') && pr4.includes('📘 長期') && pr4.includes('期限で撤退を考えず') && pr4.includes('増収増益が続いているか'), '[4] スイングは 10 営業日・📘 長期は決算の事実と値段の線');
  chk(sys2.includes('(📘 長期の建玉は除く)'), '指示文の「保有は数日〜数週間」に長期を除く');
  const lhHold = { cd: '3778', nm: 'テスト', sh: 100, bp: 1000, dt: '2026-11-02', type: 'spot', cp: 1010, lh: { on: '2026-11-04', bp: 1000, sh: 100, dt: '2026-11-02', k: 'k' } };
  sb.__l = lhHold; sb.__s = Object.assign({}, lhHold, { lh: undefined });
  const rl = run("aiRuleLines(__l, 1010, '2026-11-30')"), rs = run("aiRuleLines(__s, 1010, '2026-11-30')");
  chk(rl.heldBd === null && !rl.states.some(s => s.key === 'time'), '📘 長期は保有日数の線 (heldBd・⏰) を出さない');
  chk(rs.heldBd > 10 && rs.states.some(s => s.key === 'time'), 'スイングは保有日数の線 (⏰) が残る');
  chk(rl.stop === 920 && rl.r1 === 1080, '長期でも値段の線 (−8%・+1R) は同じ');

  console.log('--- AI に 📘 長期を伝える (【保有】・保有の線・📏・ai_calls) ---');
  sb.__rl = rl; sb.__rs = rs;
  const epL = run("aiExitPrompt(__l, __rl, '', '2026-11-30', 'normal')"), epS = run("aiExitPrompt(__s, __rs, '', '2026-11-30', 'normal')");
  chk(epL.includes('建日 2026-11-02・📘 長期 (11/4 に選んだ・期限で撤退を考えない)'), '🤝 の【保有】に「📘 長期 (M/D に選んだ・期限で撤退を考えない)」');
  chk(epL.includes('保有 期限なし (📘 長期)') && !epL.includes('保有 不明'), '🤝 の保有の線は「期限なし (📘 長期)」(「不明」と言わない)');
  chk(!epS.includes('📘') && epS.includes(' 営業日 (土日を除いた概算)'), 'スイングの建玉には 📘 を書かない');
  const rvL = run("aiReviewPrompt([{h: __l, rule: __rl}, {h: __s, rule: __rs}], [], '', '2026-11-30', 'normal')");
  chk(rvL.includes('(時点: 不明)・📘 長期 (11/4 に選んだ・期限で撤退を考えない)') && rvL.includes('保有 期限なし (📘 長期)') && (rvL.match(/📘 長期 \(/g) || []).length === 1,
      '🎯 の振り返りでも 📘 の建玉だけに「📘 長期」');
  const box = run('aiRuleBoxHTML(__l, __rl)');
  chk(box.includes('📘 長期 (11/4 に選んだ・期限なし)'), '📏 ルールの線の箱に 📘 長期');
  chk(/\.\.\.\(lhOn\(h\) \? \{lh: true\} : \{\}\)/.test(grab('analyzeHolding', 'async ')) && /\.\.\.\(lhOn\(it\.h\) \? \{lh: true\} : \{\}\)/.test(grab('doRev', 'async ')),
      'ai_calls の記録に lh: true (🤝 と 🎯 の両方・後で長期とスイングを分けて採点する)');

  console.log('--- 損切りは前日の終値で決める (STATUS §4-27 ④) ---');
  const sw = { cd: '3778', sh: 100, bp: 1000, dt: '2026-11-25', type: 'spot' };
  sb.__w = sw;
  const st1 = run("aiRuleLines(__w, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})");
  // 3 つの文 (🛑・中立・読めず) は stock-checker の説明書 09 がそのまま引いている → 文ごと固定する
  chk(st1.states[0].key === 'stop' && st1.states[0].label === '🛑 前日の終値 (11/27) が −8% の線の下 (ルールでは損切り)', '終値が線の下 → 「🛑 前日の終値 (M/D) が −8% の線の下 (ルールでは損切り)」');
  chk(st1.close && st1.close.c === 910 && st1.close.as_of === '2026-11-27', '判定に使った終値を返す (AI に渡す)');
  const st2 = run("aiRuleLines(__w, 900, '2026-11-30', {c: 950, as_of: '2026-11-27'})").states;
  chk(st2.length === 1 && st2[0].key === 'intraday' && st2[0].label === '現値 (時点不明) は −8% の線の下 (損切りかは終値で決める)' && !st2[0].label.includes('🛑'), '終値は線の上・現値は下 → 中立の 1 行 (🛑 にしない)');
  sb.__wa = Object.assign({}, sw, { cp_at: '2026-11-30' });
  chk(run("aiRuleLines(__wa, 900, '2026-11-30', {c: 950, as_of: '2026-11-27'})").states[0].label === '現値 (11/30 時点) は −8% の線の下 (損切りかは終値で決める)',
      '現値はいつの値かを書く: 「現値 (M/D 時点) は −8% の線の下 (損切りかは終値で決める)」(「場中の値」と言わない)');
  chk(!/場中の値/.test(grab('aiRuleLines')), '「場中の値」という言い方を使わない (保有スクショの取込・手入力の値もある)');
  const st3 = run("aiRuleLines(__w, 900, '2026-11-30')");
  chk(st3.states.length === 1 && st3.states[0].key === 'noclose' && st3.states[0].label === '終値を読めていない — 夜の LINE の 🛑 を確かめる' && st3.close === null,
      '終値そのものを読めていない → 「終値を読めていない — 夜の LINE の 🛑 を確かめる」');
  sb.__st3 = st3;
  chk(run("aiRuleConflict('継続', __st3)") === '', '終値を読めていないときは「継続」を ⚠️ にしない (損切りを強制しない)');
  sb.__w2 = Object.assign({}, sw, { sl: 970 });
  chk(run("aiRuleLines(__w2, 960, '2026-11-30', {c: 965, as_of: '2026-11-27'})").states[0].key === 'sl', '自分の損切りも終値で 🛑');
  chk(run("aiRuleLines(__w2, 960, '2026-11-30', {c: 990, as_of: '2026-11-27'})").states[0].key === 'intraday', '自分の損切り: 終値が上なら中立');
  const nsl = run("aiRuleLines(__w2, 960, '2026-11-30')").states[0];
  chk(nsl.key === 'noclose' && nsl.label === '終値を読めていない — 自分の損切り (970円) を終値で下回ったかを確かめる',
      '自分の損切り: 終値を読めていなければ、そう書く (夜の LINE の 🛑 は −8% だけなので、自分で終値を確かめる)');
  sb.__b = Object.assign({}, sw, { dt: '2026-11-30' });
  const stB = run("aiRuleLines(__b, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})");
  chk(stB.states.length === 1 && stB.states[0].key === 'intraday' && !stB.states[0].label.includes('🛑') && stB.close === null, '建日より前の終値 → 🛑 にしない (中立)');
  chk(run("aiRuleConflict('継続', " + JSON.stringify({ states: stB.states }) + ")") === '', '建日より前の終値では「継続」を ⚠️ にしない (損切りを強制しない)');
  chk(run("aiRuleLines(__b, 900, '2026-11-30', {c: 910, as_of: '2026-11-30'})").states[0].key === 'stop', '建日と同じ日の終値 → 🛑');
  chk(run("aiRuleLines(__w, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})").states[0].key === 'stop', '建日より後の終値 → 🛑 (これまでどおり)');
  // 建日が不明 (保有スクショの取込) → dt は取込日 = いちばん遅い建日。ボットの夜の 🛑 も取込日からの終値で見る
  sb.__u = Object.assign({}, sw, { dt_unknown: true });
  chk(run("aiRuleLines(__u, 900, '2026-11-30', {c: 910, as_of: '2026-11-27'})").states[0].key === 'stop', '建日が不明でも取込日以後の終値が線の下なら 🛑');
  chk(run("aiRuleLines(__u, 900, '2026-11-30', {c: 910, as_of: '2026-11-24'})").states[0].key === 'intraday', '建日が不明で取込日より前の終値しか無ければ中立');
  chk(run("aiRuleConflict('継続', {states: [{key: 'intraday'}]})") === '', '中立の状態では「継続」を ⚠️ にしない');
  chk(run("aiRuleConflict('継続', {states: [{key: 'stop'}]})").startsWith('⚠️'), '🛑 なら「継続」は ⚠️');
  // AI に渡す前日の終値: 分かれば値と日付、分からなければ「不明」(現値を場中の値と言わない)
  sb.__st1 = st1;
  chk(run("aiExitPrompt(__w, __st1, '', '2026-11-30', 'normal')").includes('【前日の終値】910円 (2026-11-27)'), '🤝 に前日の終値 (値と日付)');
  chk(run("aiExitPrompt(__w, __st3, '', '2026-11-30', 'normal')").includes('【前日の終値】不明'), '🤝 に「前日の終値: 不明」');
  chk(run("aiReviewPrompt([{h: __w, rule: __st3}], [], '', '2026-11-30', 'normal')").includes('  前日の終値: 不明'), '🎯 にも「前日の終値: 不明」');
  chk(/ルールの状態が「現値 \(…時点\) は…線の下」や「終値を読めていない」なら損切りと決めつけず/.test(princ2), '指示文: 中立の状態 (現値だけ線の下・終値を読めていない) は損切りと決めつけない');

  console.log('--- 終値と祝日は 💱 を開く前でも端末の控えから読む ---');
  sb._pc = { payload: { as_of: '2026-11-27', stocks: { '37780': { c: 910 } } } };
  const lc = run("aiLastClose({cd: '3778'})");
  chk(lc && lc.c === 910 && lc.as_of === '2026-11-27', 'aiLastClose は読み込み済みの pretrade から終値を読む');
  chk(run("aiLastClose({cd: '9999'})") === null, '銘柄が無ければ null');
  sb._pc = null; delete store.tj_pretrade;
  chk(run("aiLastClose({cd: '3778'})") === null && JSON.stringify(run('_ssHolidays()')) === '[]', '読み込みも端末の控えも無ければ null・祝日は空 (取りに行かない)');
  store.tj_pretrade = JSON.stringify({ payload: { as_of: '2026-11-27', holidays: ['2026-11-23'], stocks: { '37780': { c: 850 } } }, fetchedAt: 1 });
  sb._pc = null;
  const lc2 = run("aiLastClose({cd: '3778'})");
  chk(lc2 && lc2.c === 850 && lc2.as_of === '2026-11-27', '💱 を開く前 (_pc が null) でも端末の控えから終値を読む');
  sb._pc = null;
  chk(JSON.stringify(run('_ssHolidays()')) === '["2026-11-23"]', '祝日も端末の控えから読む (📘 の窓・🛡 の期限)');
  // −15% の建玉: 💱 を開く前の 🤝 でも 🛑 と ⚠️ が出る (P6)
  sb._pc = null;
  sb.__p6 = { cd: '3778', sh: 100, bp: 1000, dt: '2026-11-25', type: 'spot', cp: 850 };
  sb.__r6 = run("aiRuleLines(__p6, 850, '2026-11-30', aiLastClose(__p6))");
  chk(sb.__r6.states[0].key === 'stop' && run("aiRuleConflict('継続', __r6)").startsWith('⚠️'), '💱 を開く前でも −15% の建玉は 🛑・「継続」に ⚠️');
  // 古い控えの終値は使わない: 前の営業日より前なら「終値を読めていない」
  const fresh = (asOf, hol, c) => { sb._pc = { payload: { as_of: asOf, holidays: hol, stocks: { '37780': { c: c || 850 } } } }; };
  const lcAt = (today) => run("aiLastClose({cd: '3778'}, '" + today + "')");
  sb.__hOld = { cd: '3778', sh: 100, bp: 1000, dt: '2026-11-25', type: 'spot', cp: 850 };
  fresh('2026-11-27', ['2026-11-23']);
  chk(lcAt('2026-11-30') && lcAt('2026-11-30').c === 850, '月曜に前の金曜の終値は使う');
  fresh('2026-11-30', ['2026-11-23']);
  sb.__cOk = lcAt('2026-12-01');
  chk(sb.__cOk && sb.__cOk.as_of === '2026-11-30', '前の営業日の終値は使う');
  chk(run("aiRuleLines(__hOld, 850, '2026-12-01', __cOk)").states[0].key === 'stop', '前の営業日の終値が線の下なら 🛑');
  fresh('2026-11-20', ['2026-11-23']);
  sb.__cOld = lcAt('2026-12-01');
  chk(sb.__cOld === null, '3 営業日前の終値は読めていない扱い (null)');
  sb.__stOld = run("aiRuleLines(__hOld, 850, '2026-12-01', __cOld)");
  chk(sb.__stOld.states.length === 1 && sb.__stOld.states[0].key === 'noclose' && sb.__stOld.states[0].label === '終値を読めていない — 夜の LINE の 🛑 を確かめる' && sb.__stOld.close === null,
      '古い終値では 🛑 を作らず「終値を読めていない」');
  chk(run("aiRuleConflict('継続', __stOld)") === '', '古い終値で「継続」を ⚠️ にしない');
  fresh('2026-11-20', ['2026-11-23']);
  chk(lcAt('2026-11-24') && lcAt('2026-11-24').c === 850, '祝日 (11/23) の翌営業日 11/24 に連休前 (11/20) の終値は使う');
  fresh('2026-11-20', []);
  chk(lcAt('2026-11-24') && lcAt('2026-11-24').c === 850, '祝日の一覧が空でも余裕を見て連休前の終値は使う');
  chk(/try \{ await loadPretrade\(\); \} catch \(e\) \{\}[\s\S]*aiRuleLines\(h, cp, today, aiLastClose\(h\)\)/.test(grab('analyzeHolding', 'async ')),
      '🤝 は終値 (pretrade.json) を読んでからルールの線を計算する');
  const rev = grab('doRev', 'async ');
  chk(/const pcReady = loadPretrade\(\)/.test(rev) && rev.indexOf('await pcReady') >= 0 && rev.indexOf('await pcReady') < rev.indexOf('aiRuleLines('),
      '🎯 も終値を読んでからルールの線を計算する');
  chk(grab('_ssHolidays').includes('_pcPayload()') && grab('_ssRules').includes('_pcPayload()') && grab('aiLastClose').includes('_pcPayload()'),
      '🛡 の祝日・ルールの値と 🤝 の終値は同じ _pcPayload から');

  // ── 箱 2: 書き出し・バックアップ・自動公開を本物の関数で通す ──
  function mkBox(today) {
    const st = {};
    const ui = { toast: [], uploads: [], conc: 0, maxConc: 0, gate: null, blob: null };
    const els = {};
    const elem = id => (els[id] = els[id] || { value: '', checked: false, innerHTML: '', textContent: '', classList: { contains: () => false } });
    const box = {
      console, Date, String, Number, Math, Object, Array, JSON, Set, Map, Promise, parseInt, parseFloat, isNaN, setTimeout,
      localStorage: { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); }, removeItem: k => { delete st[k]; } },
      document: { getElementById: elem, createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} } },
      toast: m => ui.toast.push(m), confirm: () => true, alert: () => {},
      rHold() {}, calcS() {}, rDash() {}, rTH() {}, rWatch() {}, onAct() {}, renderJournalStatus() {}, setPubState() {},
      isShortlisted: () => true, ymdJST: () => today, TODAY: today, _pc: null, H: [], T: [], cash: 0, W: [],
      Blob: class { constructor(parts) { ui.blob = parts.join(''); } },
      URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
      FileReader: class { readAsText(f) { this.onload({ target: { result: f.text } }); } },
      publishHumanPaperTrades: async () => {
        ui.conc++; ui.maxConc = Math.max(ui.maxConc, ui.conc);
        ui.uploads.push(JSON.parse(JSON.stringify(box._buildHumanPaperTradesPayload())));
        if (ui.gate) await ui.gate;
        ui.conc--;
      },
    };
    box.window = box;
    vm.createContext(box);
    vm.runInContext([
      "const KH='tj_h5', KT='tj_t5', KC='tj_c5', KW='tj_w2';", constArrow('ld'), constArrow('sv'),
      constBlock('AI_CALLS_KEY'), constBlock('MAX_PLAUSIBLE_HOLD_DAYS'), constBlock('LH_MAX'), constBlock('LH_PICK_BD'), constBlock('LH_KEY'),
      constBlock('PC_CACHE_KEY'), 'let _apRun = null, _apAgain = false;',
      ...['pcIsBiz', 'pcAddBiz', 'pcCode5', 'pcMd', '_jstShort', 'ssConfirmedOn', '_pcPayload', '_ssHolidays', 'lhOn', '_isYmd', '_lhDives',
          'lhDiveRow', 'lhDiveDay', 'lhDiveBefore', 'lhPickWindow', 'lhEligibility', '_lhRead', '_lhWrite', '_lhKey', 'lhStored', 'lhSet',
          'lhReconcile', 'lhReconcileAll', 'lhToastDropped', 'holdDateProblem', 'uDT', '_isOpenAction', 'positionPnl', 'matchRoundTrips',
          'consolidateRounds', 'splitImplausibleRounds', 'typeLabel', '_noteReasonSuffix', 'getSkips', 'getPendingExits', 'getAiCalls',
          '_buildHumanPaperTradesPayload', 'doTrade', 'exportAllData', 'importAllData'].map(n => grab(n)),
      grab('maybeAutoPublish', 'async '),
    ].join('\n'), box);
    const r = c => vm.runInContext(c, box);
    const sell = (sh, p) => { elem('ta').value = 'sell'; elem('tc').value = '3778'; elem('tn').value = 'テスト'; elem('tsh').value = String(sh);
                              elem('tp').value = String(p); elem('ttype').value = 'spot'; r('doTrade()'); };
    return { box, st, ui, r, sell, payload: () => JSON.parse(r('JSON.stringify(_buildHumanPaperTradesPayload())')) };
  }
  const HOLD = "{cd: '3778', nm: 'テスト', sh: 200, bp: 1000, dt: '2026-11-25', type: 'spot', cp: 1000, ss: {on: '2026-11-25', bp: 1000, sh: 200}}";
  const BUY = "{id: 1, a: 'buy', cd: '3778', nm: 'テスト', sh: 200, p: 1000, dt: '2026-11-25', type: 'spot'}";

  console.log('--- 書き出し (本物の関数で): 📘 を付けて全部売った決済の行に long_hold_on ---');
  {
    const x = mkBox('2026-12-10');
    x.r(`T = [${BUY}]; H = [${HOLD}]; lhSet(H[0], '2026-11-26'); sv(KH, H);`);
    x.sell(200, 1160);
    const p = x.payload();
    const closed = p.trades.filter(t => t.exit_date);
    chk(x.box.H.length === 0 && closed.length === 1 && closed[0].long_hold_on === '2026-11-26' && closed[0].exit_price === 1160 &&
        closed[0].shares === 200 && closed[0].entry_date === '2026-11-25', '決済の行: entry 11/25・exit 12/10 1,160 円・200 株・long_hold_on 11/26');
  }
  console.log('--- 書き出し: 同じ日・同じ銘柄の信用の決済には付けない ---');
  {
    const x = mkBox('2026-12-10');
    x.r(`_lhWrite({'37780|2026-11-25': '2026-11-26'});
         T = [${BUY}, {id: 2, a: 'sell', cd: '3778', nm: 'テスト', sh: 200, p: 1160, dt: '2026-12-10', type: 'spot'},
              {id: 3, a: 'buy', cd: '3778', nm: 'テスト', sh: 100, p: 1000, dt: '2026-11-25', type: 'margin'},
              {id: 4, a: 'sell', cd: '3778', nm: 'テスト', sh: 100, p: 1100, dt: '2026-12-05', type: 'margin'}];`);
    const rows = x.payload().trades;
    const spot = rows.find(t => t.note.startsWith('現物')), mrg = rows.find(t => t.note.startsWith('信用買建'));
    chk(spot && spot.long_hold_on === '2026-11-26' && mrg && !('long_hold_on' in mrg), '現物の行だけ long_hold_on (信用買建の行には付けない)');
  }
  console.log('--- 書き出し: 📘 の決済は 1 年を超えても外さない (年の入力ミスの扱いにしない) ---');
  {
    const x = mkBox('2027-03-01');
    x.r(`_lhWrite({'44440|2026-01-05': '2026-01-06'});
         T = [{id: 1, a: 'buy', cd: '4444', nm: 'A', sh: 100, p: 1000, dt: '2026-01-05', type: 'spot'},
              {id: 2, a: 'sell', cd: '4444', nm: 'A', sh: 100, p: 1500, dt: '2027-02-01', type: 'spot'},
              {id: 3, a: 'buy', cd: '5555', nm: 'B', sh: 100, p: 1000, dt: '2026-01-05', type: 'spot'},
              {id: 4, a: 'sell', cd: '5555', nm: 'B', sh: 100, p: 900, dt: '2027-02-01', type: 'spot'}];`);
    const p = x.payload();
    const a = p.trades.find(t => t.code === '44440');
    chk(a && a.long_hold_on === '2026-01-06' && !p.needs_review.some(n => n.code === '44440'), '📘 の 392 日の決済は書き出す');
    chk(!p.trades.some(t => t.code === '55550') && p.needs_review.some(n => n.code === '55550'), '📘 の無い 1 年超はこれまでどおり「要確認」');
  }
  console.log('--- バックアップに 📘 の印を入れて戻す ---');
  {
    const x = mkBox('2026-12-10');
    x.r(`T = [${BUY}]; H = [${HOLD}]; lhSet(H[0], '2026-11-26'); _lhWrite(Object.assign(_lhRead(), {'99990|2026-10-01': '2026-10-02'}));`);
    x.r('exportAllData()');
    const bk = JSON.parse(x.ui.blob);
    chk(bk.long_holds && bk.long_holds['37780|2026-11-25'] === '2026-11-26' && bk.long_holds['99990|2026-10-01'] === '2026-10-02', 'エクスポートに long_holds (決済した後の印も)');
    const y = mkBox('2026-12-10');
    bk.trades = bk.trades.concat([{ id: 7, a: 'buy', cd: '9999', nm: 'C', sh: 100, p: 500, dt: '2026-10-01', type: 'spot' },
                                  { id: 8, a: 'sell', cd: '9999', nm: 'C', sh: 100, p: 520, dt: '2026-11-02', type: 'spot' }]);
    y.box.__ev = { target: { files: [{ text: JSON.stringify(bk) }], value: 'x' } };
    y.r('importAllData(__ev)');
    const lk2 = JSON.parse(y.st.tj_long_holds || '{}');
    chk(lk2['99990|2026-10-01'] === '2026-10-02' && lk2['37780|2026-11-25'] === '2026-11-26', 'インポートで long_holds を戻す');
    chk(y.payload().trades.find(t => t.code === '99990').long_hold_on === '2026-10-02', '戻した後も決済の行に long_hold_on');
    // long_holds の無い古いバックアップ: 保有の効いている印から LH_KEY を書き直す → 戻した後に売っても残る (P3)
    const z = mkBox('2026-12-10');
    delete bk.long_holds;
    bk.trades = [JSON.parse(JSON.stringify(eval('(' + BUY + ')')))];
    z.box.__ev = { target: { files: [{ text: JSON.stringify(bk) }], value: 'x' } };
    z.r('importAllData(__ev)');
    chk(JSON.parse(z.st.tj_long_holds || '{}')['37780|2026-11-25'] === '2026-11-26', 'long_holds の無いバックアップでも、保有の印を LH_KEY に書き直す');
    z.sell(200, 1160);
    chk(z.payload().trades.find(t => t.exit_date).long_hold_on === '2026-11-26', '戻した後に全部売っても決済の行に long_hold_on');
    chk(/long_holds: _lhRead\(\)/.test(grab('exportAllData')) && grab('importAllData').indexOf('_lhWrite(data.long_holds)') < grab('importAllData').indexOf('sv(KH, H)'),
        'バックアップの文: エクスポートに long_holds・インポートは保有を保存する前に戻す');
  }
  console.log('--- 自動公開は 1 本ずつ・操作を終えた後の中身で ---');
  {
    const x = mkBox('2026-12-10');
    x.st.tj_ghpat = 'x';
    x.r(`T = [${BUY}]; H = [${HOLD}]; lhSet(H[0], '2026-11-26'); sv(KH, H);`);
    x.r("uDT(0, '2026-11-24')");
    chk(x.ui.uploads.length === 0, '公開は操作の後 (その場では送らない)');
    await until(() => x.ui.uploads.length && x.ui.toast.some(m => m.includes('長期の印を外しました')));
    await tick(60);   // 2 本目が来ないことを確かめる
    chk(x.ui.uploads.length === 1, '📘 の建玉の建日を直す (保存の入口で印が外れる + uDT) → 公開は 1 回');
    chk(x.ui.uploads[0].trades[0].entry_date === '2026-11-24' && !('long_hold_on' in x.ui.uploads[0].trades[0]), '公開した中身は直した後 (建日 11/24・📘 なし)');
    chk(x.ui.toast.some(m => m.startsWith('📅 取得日を')) && x.ui.toast.some(m => m.includes('長期の印を外しました')), '「取得日を直しました」の後に「📘 長期の印を外しました」');
  }
  {
    const x = mkBox('2026-12-10');
    x.st.tj_ghpat = 'x';
    x.r(`T = [${BUY}]; H = [${HOLD}]; lhSet(H[0], '2026-11-26'); sv(KH, H);`);
    x.sell(100, 1160);   // 📘 の建玉の一部を売る: 株数が変わって印が外れ、公開が始まる
    await until(() => x.ui.uploads.length);
    await tick(60);
    const up = x.ui.uploads;
    const sold = up.length ? up[0].trades.find(t => t.exit_date) : null;
    const open = up.length ? up[0].trades.find(t => !t.exit_date) : null;
    chk(up.length === 1 && sold && sold.exit_date === '2026-12-10' && sold.shares === 100 && sold.exit_price === 1160 && open && open.shares === 100,
        '一部の売り: 公開は 1 回で、売りを記録した後の中身 (決済 100 株 + 残り 100 株)');
  }
  {
    const x = mkBox('2026-12-10');
    x.st.tj_ghpat = 'x';
    let release;
    x.ui.gate = new Promise(res => { release = res; });
    x.r('maybeAutoPublish()');
    await until(() => x.ui.uploads.length);
    chk(x.ui.uploads.length === 1 && x.ui.conc === 1, '1 本目が送信中');
    x.r('maybeAutoPublish()'); x.r('maybeAutoPublish()');
    await tick(60);
    chk(x.ui.uploads.length === 1, '送信中に呼ばれても重ねて送らない');
    release();
    await until(() => x.ui.uploads.length >= 2);
    await tick(60);
    chk(x.ui.uploads.length === 2 && x.ui.maxConc === 1, '終わった後にもう 1 回だけ送る (同時に 2 本は送らない)');
    const y = mkBox('2026-12-10');
    y.r('maybeAutoPublish()');
    await tick(60);
    chk(y.ui.uploads.length === 0, 'PAT が無ければ送らない');
  }

  // ── 箱 4: deep_dives.json の取り直し (時刻は固定・今の時計に依存しない) ──
  console.log('--- deep_dives.json: 朝の深掘りより前に取った分は 8:00 を過ぎたら取り直す ---');
  {
    const st = {};
    let now = Date.parse('2026-12-03T08:30:00+09:00'), fetches = 0, rendered = 0, held = 0, focusInList = false;
    class FixedDate extends Date { static now() { return now; } }
    const FRESH = { generated_at: '2026-12-03T05:50+09:00', rows: [{ code: '37780', first_made_on: '2026-12-03', first_made_at: '2026-12-03T05:44+09:00' }] };
    const b4 = {
      Date: FixedDate, Number, Array, JSON, String, Math, window: {},
      localStorage: { getItem: k => (k in st ? st[k] : null), setItem: (k, v) => { st[k] = String(v); } },
      document: { activeElement: null, getElementById: id => id === 'page-hold' ? { classList: { contains: c => c === 'on' } }
                                                     : id === 'hList' ? { contains: () => focusInList } : null },
      _fetchJSON: async () => { fetches++; return FRESH; },
      renderDeepDives: () => { rendered++; }, renderPretrade: () => {}, rHold: () => { held++; },
    };
    vm.createContext(b4);
    vm.runInContext([constBlock('DD_RETRY_MS'), 'let _ddTriedAt = 0;', grab('ddNeedsRefetch'), grab('refreshDeepDivesIfStale', 'async ')].join('\n'), b4);
    const nr = (d, t) => { b4.__d = d; b4.__n = Date.parse(t); return vm.runInContext('ddNeedsRefetch(__d, __n)', b4); };
    const YEST = { generated_at: '2026-12-02T05:44+09:00', rows: [] };
    chk(nr(null, '2026-12-03T03:00:00+09:00') === true, '読めていなければ取り直す');
    chk(nr(YEST, '2026-12-03T08:30:00+09:00') === true, '昨日の分・今 8:30 → 取り直す');
    chk(nr(YEST, '2026-12-03T07:00:00+09:00') === false, '昨日の分でも 8:00 より前は取り直さない (朝の深掘りの前)');
    chk(nr(FRESH, '2026-12-03T10:00:00+09:00') === false, '今朝 05:50 の分は取り直さない');
    chk(nr({ rows: [] }, '2026-12-03T09:00:00+09:00') === true, '作った時刻が無ければ取り直す');
    st.tj_reports_cache = JSON.stringify({ date: '2026-12-03', deepDives: YEST, pullback: { x: 1 } });
    b4.window._deepDivesData = YEST;
    const r1 = await vm.runInContext('refreshDeepDivesIfStale()', b4);
    const cache = JSON.parse(st.tj_reports_cache);
    chk(r1 === true && fetches === 1 && b4.window._deepDivesData === FRESH && cache.deepDives.generated_at === FRESH.generated_at && cache.pullback.x === 1 && rendered === 1 && held === 1,
        '取り直して、画面と端末の控えの deep_dives だけを入れ替え、開いている保有タブを描き直す');
    b4.window._deepDivesData = YEST;
    await vm.runInContext('refreshDeepDivesIfStale()', b4);
    chk(fetches === 1, '30 分に 1 回まで');
    now += 31 * 60000; focusInList = true;
    await vm.runInContext('refreshDeepDivesIfStale()', b4);
    chk(fetches === 2 && held === 1, '31 分後なら取り直す・保有タブで入力の途中なら描き直さない');
    chk(/if \(id==='hold'\)\s*\{ rHold\(\); refreshDeepDivesIfStale\(\); \}/.test(grab('go')) && /if \(id==='trade'\) \{[^}]*refreshDeepDivesIfStale\(\)/.test(grab('go')),
        '💼 保有・💱 売買タブを開いたら確かめる');
    const lmr = grab('loadMorningReports', 'async ');
    const same = lmr.slice(lmr.indexOf('if (!forceRefresh'), lmr.indexOf('return;', lmr.indexOf('if (!forceRefresh')));
    chk(same.includes('refreshDeepDivesIfStale()'), 'その日のキャッシュで済ませるときも deep_dives.json だけは確かめる');
  }

  console.log(bad ? `\nRESULT: ${bad} NG` : '\nRESULT: OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
