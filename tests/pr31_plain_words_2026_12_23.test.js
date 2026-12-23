/**
 * 言葉の言い換え (stock-checker の PLAIN_WORDS_PWA_ENABLED・2026-12-23)。
 *
 *   node tests/pr31_plain_words_2026_12_23.test.js
 *
 * 公開 JSON の plain_words が true のときだけ見出しを平易な言い方にする。false / 無しなら今のまま。
 * 数字・印・並び順は変えない。
 */
const fs = require('fs'), vm = require('vm');
const HTML = fs.readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let bad = 0;
const chk = (ok, label) => { console.log(`  ${ok ? 'OK  ' : 'NG  '}${label}`); if (!ok) bad++; };
const all = scripts.join('\n');
function grab(name) {
  const i = all.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(`${name} not found`);
  let d = 0, k = all.indexOf('{', i);
  for (; k < all.length; k++) { if (all[k] === '{') d++; else if (all[k] === '}') { d--; if (!d) break; } }
  return all.slice(i, k + 1);
}
const els = {};
const PAIRS = ['pullbackWords', 'briefTitle', 'briefWords'];
['dpullback', 'pullbackCount', 'dcandbriefs', 'candBriefCount', ...PAIRS.flatMap(p => [p + 'Old', p + 'New'])]
  .forEach(id => { els[id] = { innerHTML: '', textContent: '', style: {} }; });
const sb = { console, window: {}, Date, document: { getElementById: id => els[id] || null } };
vm.createContext(sb);
vm.runInContext([
  ...['_escape', '_safeUrl', '_marginAlertHtml', '_dropFactsHtml', '_aiCardHtml', '_breadthLine',
      '_marketScheduleHtml', '_swapWords', 'renderPullback', '_renderPullbackCard',
      'renderCandidateBrief', '_renderBriefCard', '_niceNum', 'chartCaption'].map(grab),
  "const AI_SECTION_LABELS = {}; const PULLBACK_SHOW_LIMIT = 10; let _pullbackShowAll = false;",
  "let _pullbackSort = 'turn'; function isShortlisted() { return false; } function ymdJST() { return '2026-12-23'; }",
].join('\n'), sb);

const pb = () => ({ as_of_date: '2026-12-22', universe_size: 800, pullback_passed: 14, candidate_count: 1,
  candidates: [{ code: '40880', ticker: '4088', name: 'A', pullback: { drawdown_60d_pct: 10.9 },
    brief: { pullback: 'p', turn: 't', levels: 'l', valuation: 'v', earnings: 'e', one_liner: 'x' } }] });
const kb = () => ({ generated_at: '2026-12-20', count: 1, note: 'n',
  candidates: [{ code: '58570', ticker: '5857', name: 'B',
    metrics: { per: 8.1, roe_pct: 18.2, peg: 0.02, growth_yoy_pct: 53.3, eps_growth_yoy_pct: 72.4, adv_jpy: 2.5e9, upward_revision: true },
    demand_supply: { margin_ratio: 4.2, vol_ratio: 0.6, vol_avg20: 123000, short_balance_pct: 1.7 },
    brief: { guardian: '⚠️ g', value: 'v', earnings: 'e', demand_supply: 'd', volatility: 'w', one_liner: 'o', as_of_short: '2026-12-12', squeeze: true } }] });
const run = (d, k) => {
  sb.d = d; sb.k = k;
  vm.runInContext('renderPullback(d); renderCandidateBrief(k);', sb);
  return { p: els.dpullback.innerHTML, b: els.dcandbriefs.innerHTML };
};
const text = h => h.replace(/<[^>]*>/g, '\n');
const nums = h => (text(h).match(/\d+(?:\.\d+)?/g) || []);
const OLD_P = ['母集団', '押し目', '決算通過', '転換', '60日高値比', 'よく売買された価格帯', '参考指標'];
const OLD_B = ['割安', 'クオリティ', '需給', '信用残', '生数値', '踏み上げ', '出来高', '番人', '空売残'];

console.log('--- 印が無い / false なら今の見出し ---');
const none = run(pb(), kb());
const off = run({ ...pb(), plain_words: false }, { ...kb(), plain_words: false });
chk(none.p === off.p && none.b === off.b, '無しと false は同じ');
OLD_P.forEach(w => chk(off.p.includes(w), `押し目: ${w}`));
OLD_B.forEach(w => chk(off.b.includes(w), `井村流: ${w}`));
PAIRS.forEach(p => chk(els[p + 'Old'].style.display === '' && els[p + 'New'].style.display === 'none', `${p} は今の文`));
const str = run({ ...pb(), plain_words: 'false' }, { ...kb(), plain_words: 1 });
chk(str.p === off.p && str.b === off.b, 'true 以外の値では切り替えない');

console.log('--- true なら平易な見出し ---');
const on = run({ ...pb(), plain_words: true }, { ...kb(), plain_words: true });
OLD_P.forEach(w => chk(!on.p.includes(w), `押し目: ${w} が残らない`));
OLD_B.forEach(w => chk(!on.b.includes(w), `井村流: ${w} が残らない`));
['💰 株価の水準', '📐 売買の多い値段', '60日の高値から'].forEach(w => chk(on.p.includes(w), w));
['💰 株価の水準と稼ぐ力', '🔄 売り買いの量', '空売りの数字は 2026-12-12 時点', '📊 もとの数字'].forEach(w => chk(on.b.includes(w), w));
PAIRS.forEach(p => chk(els[p + 'Old'].style.display === 'none' && els[p + 'New'].style.display === '', `${p} は言い換えた文`));
nums(off.p).concat(nums(off.b)).forEach(n => { if (!nums(on.p).concat(nums(on.b)).includes(n)) chk(false, `数字が消えた: ${n}`); });
['🆙', '🚀', '⚠️'].forEach(m => chk(on.b.split(m).length === off.b.split(m).length, `印 ${m} の数は同じ`));
const FORBIDDEN = ['割安', '狙い目', 'おすすめ', '推奨', '買え', '売れ', '反発', '底値', '踏み上げ'];
const statics = PAIRS.map(p => (HTML.match(new RegExp(`id="${p}New"[^>]*>(.*?)</(?:div|span)>`)) || [])[1]);
chk(statics.every(Boolean), '静的な見出しの言い換えが 3 つある');
FORBIDDEN.forEach(w => chk(![text(on.p), text(on.b), ...statics].join('').includes(w), `禁止語なし: ${w}`));
run(pb(), kb());
chk(els.briefTitleOld.style.display === '', '印が消えたら今の文へ戻る');

console.log('--- チャートの凡例 ---');
sb.ch = { n: 110, from: 'a', to: 'b', lines: { stop: 2702 } };
const c0 = vm.runInContext('chartCaption(ch)', sb), c1 = vm.runInContext('chartCaption(ch, true)', sb);
chk(['MA25', 'MA75', '-8%ストップ(2,702円)', '高安が集まった価格', '52週高安'].every(w => c0.includes(w)), '今の凡例');
chk(['25日の平均株価', '75日の平均株価', '-8%の損切りライン(2,702円)', '高値・安値が何度もついた値段'].every(w => c1.includes(w)), '言い換えた凡例');
chk(!/MA\d|ストップ|高安|価格帯|反発/.test(c1), '凡例に専門用語が残らない');
chk(all.includes("chartCaption(ch, (window._pullbackData || {}).plain_words === true)"), 'チャートを開く側が印を渡す');

console.log(bad ? `\n❌ ${bad} 件 NG` : '\n✅ すべて OK');
process.exit(bad ? 1 : 0);
