/* 計算エンジンの自己テスト。tests.html から読み込まれる */
(function () {
  'use strict';
  const E = PG.engine;
  const out = [];
  let pass = 0;
  let fail = 0;

  function near(a, b, tol = 1e-6) {
    return Math.abs(a - b) <= tol;
  }
  function check(name, actual, expected, tol) {
    const ok = near(actual, expected, tol);
    ok ? pass++ : fail++;
    out.push({ ok, name, actual, expected });
  }
  function base(over) {
    return Object.assign(
      {
        glasses: [{ v: 1 }, { v: 1 }, { v: 5 }],
        P: 0, Pmax: 100, F: 0, Fmax: 100, handLimit: 5, drunk: 0,
        hand: [], rules: [], limitCard: null,
        settings: { changeCost: 10, changesUsed: 0, taxPerCard: 0, badbuzzMode: 'fixed', pool: { hellmouth: true, hellquila: true }, soul5: {}, astaquilaV: 0 },
      },
      over
    );
  }
  const byLabel = (res, label) => res.results.find((r) => r.label === label);
  const noCard = (res) => byLabel(res, 'カードを使わずに飲む').stats;

  // 1. カードなし 1-1-5: 自分もファムも期待値 7/3
  {
    const s = noCard(E.analyze(base()));
    check('カードなし 1-1-5: 自分 +7/3%', s.dp, 7 / 3);
    check('カードなし 1-1-5: ファム +7/3%', s.df, 7 / 3);
  }
  // 2. ブレイクスルー: 自分0、ファム7/3
  {
    const s = byLabel(E.analyze(base({ P: 2, Pmax: 100, hand: [{ id: 'breakthrough', lv: 1 }] })), 'ブレイクスルー Lv1').stats;
    check('ブレイクスルー: 自分 0', s.dp, 0);
    check('ブレイクスルー: ファム +7/3%', s.df, 7 / 3);
  }
  // 3. チェック Lv1: 自分 1、ファム 3
  {
    const s = byLabel(E.analyze(base({ P: 1, hand: [{ id: 'check', lv: 1 }] })), 'チェック Lv1').stats;
    check('チェック: 自分 +1%', s.dp, 1);
    check('チェック: ファム +3%', s.df, 3);
  }
  // 4. ダブル: 2倍
  {
    const s = noCard(E.analyze(base({ rules: ['double'] })));
    check('ダブル: 自分 +14/3%', s.dp, 14 / 3);
    check('ダブル: ファム +14/3%', s.df, 14 / 3);
  }
  // 5. 悪魔の祝福 Lv1 (P=10): 自分 7/3, ファム 0.5*14/3 + 0.5*7/3 = 3.5
  {
    const s = byLabel(E.analyze(base({ P: 10, hand: [{ id: 'blessing', lv: 1 }] })), '悪魔の祝福 Lv1').stats;
    check('祝福: 自分 +7/3%', s.dp, 7 / 3);
    check('祝福: ファム +3.5%', s.df, 3.5);
  }
  // 6. 終杯宣告: F=25/30, 5-5-5 → 30 は上限-6 の 24 に戻る
  {
    const s = noCard(E.analyze(base({ glasses: [{ v: 5 }, { v: 5 }, { v: 5 }], F: 25, Fmax: 30, rules: ['lastcall'] })));
    check('終杯宣告: 勝ち確率 0', s.win, 0);
    check('終杯宣告: ファム終了時 24', s.fEnd, 24);
    const s2 = noCard(E.analyze(base({ glasses: [{ v: 5 }, { v: 5 }, { v: 5 }], F: 25, Fmax: 30 })));
    check('通常: 勝ち確率 1', s2.win, 1);
    check('通常: オーバーキルではない', s2.ok, 0);
  }
  // 7. オーバーキル: F=25/30, 9-9-9 ダブル → 43 ≥ 40
  {
    const s = noCard(E.analyze(base({ glasses: [{ v: 9 }, { v: 9 }, { v: 9 }], F: 25, Fmax: 30, rules: ['double'] })));
    check('オーバーキル確率 1', s.ok, 1);
  }
  // 8. ピューキーキス Lv1: P=26/30, 5-5-5 → 自分0、ファム+10
  {
    const s = byLabel(
      E.analyze(base({ glasses: [{ v: 5 }, { v: 5 }, { v: 5 }], P: 26, Pmax: 30, F: 0, Fmax: 100, hand: [{ id: 'kiss', lv: 1 }] })),
      'ピューキーキス Lv1'
    ).stats;
    check('キス: 自分の終了時 26', s.pEnd, 26);
    check('キス: ファム終了時 10', s.fEnd, 10);
  }
  // 9. 錯乱の鐘 MAX: ファム 14/3、自分 7/3
  {
    const s = byLabel(E.analyze(base({ P: 46, hand: [{ id: 'bell', lv: 4 }] })), '錯乱の鐘 MAX').stats;
    check('鐘MAX: ファム +14/3%', s.df, 14 / 3);
    check('鐘MAX: 自分 +7/3%', s.dp, 7 / 3);
  }
  // 10. チェンジ分布: ヘルモット+ヘルテキーラ → 111:1/8 115:3/8 155:3/8 555:1/8
  {
    const t = E.tableDist(E.valueDist(E.buildCtx(base())));
    const p = (k) => (t.find((x) => x.vals.join(',') === k) || { prob: 0 }).prob;
    check('分布 1,1,1', p('1,1,1'), 1 / 8);
    check('分布 1,1,5', p('1,1,5'), 3 / 8);
    check('分布 1,5,5', p('1,5,5'), 3 / 8);
    check('分布 5,5,5', p('5,5,5'), 1 / 8);
  }
  // 11. 必要酔い度不足のカードは使えない
  {
    const res = E.analyze(base({ P: 5, hand: [{ id: 'blessing', lv: 1 }] }));
    check('祝福 P=5 は使用不可', res.invalid.length, 1);
    const fog = E.analyze(base({ P: 5, rules: ['brainfog'], hand: [{ id: 'check', lv: 1 }] }));
    check('ブレインフォグでチェック(必要21)も使用不可', fog.invalid.length, 1);
  }
  // 12. トゥーハンド Lv1 1-1-5 (P=2): 最善は1と1を飲み、5をファムへ → 期待値は確率的
  {
    const s = byLabel(E.analyze(base({ P: 2, hand: [{ id: 'twohand', lv: 1 }] })), 'トゥーハンド Lv1').stats;
    // 並びが分からないので、どの1杯を残してもファムの期待値 7/3、自分は 14/3
    check('トゥーハンド: ファム +7/3%', s.df, 7 / 3);
    check('トゥーハンド: 自分 +14/3%', s.dp, 14 / 3);
  }
  // 13. 悪魔のお触れ: ファムは減る (F=10)
  {
    const s = noCard(E.analyze(base({ F: 10, rules: ['decree'] })));
    check('お触れ: ファム -7/3%', s.df, -7 / 3);
  }
  // 14. 悪酔い(固定+1)は自分の1杯ごとの上昇+1
  {
    const s = noCard(E.analyze(base({ hand: [{ id: 'badbuzz', lv: 1 }] })));
    check('悪酔い: 自分 +7/3+1%', s.dp, 7 / 3 + 1);
  }

  // 16. 天国地獄 Lv2 (選べる): お水にして自分で飲む → 自分 -3、ファム 7/3
  {
    const s = byLabel(E.analyze(base({ P: 14, hand: [{ id: 'heavenhell', lv: 2 }] })), '天国地獄 Lv2').stats;
    check('天国地獄Lv2: 自分 -3%', s.dp, -3);
    check('天国地獄Lv2: ファム +7/3%', s.df, 7 / 3);
  }
  // 17. 天国地獄 Lv1 (50%): お水なら飲む / ヘルスピリタスなら避ける の平均
  //     自分 (-3 + 7/3)/2 = -1/3、ファム (7/3 + 17/3)/2 = 4
  {
    // P=5 (P=2 だとお水で酔い度が0未満にならず -2 で止まるため)
    const s = byLabel(E.analyze(base({ P: 5, hand: [{ id: 'heavenhell', lv: 1 }] })), '天国地獄 Lv1').stats;
    check('天国地獄Lv1: 自分 -1/3%', s.dp, -1 / 3);
    check('天国地獄Lv1: ファム +4%', s.df, 4);
  }
  // 18. レベルは酔い度から自動で決まる
  {
    const lab = (over) => E.analyze(base(over)).results.map((r) => r.label);
    check('酔い25 → チェック Lv3', lab({ P: 25, hand: [{ id: 'check' }] }).includes('チェック Lv3') ? 1 : 0, 1);
    check('酔い37 → チェック MAX', lab({ P: 37, hand: [{ id: 'check' }] }).includes('チェック MAX') ? 1 : 0, 1);
    check('酔い24 → チェック Lv2', lab({ P: 24, hand: [{ id: 'check' }] }).includes('チェック Lv2') ? 1 : 0, 1);
    const capped = lab({ P: 40, hand: [{ id: 'check' }], settings: Object.assign(base().settings, { levelCap: { check: 2 } }) });
    check('強化上限Lv2 → 酔い40でも チェック Lv2', capped.includes('チェック Lv2') ? 1 : 0, 1);
    check('ブレインフォグ 酔い33 → チェック Lv2 (13+20)', lab({ P: 33, rules: ['brainfog'], hand: [{ id: 'check' }] }).includes('チェック Lv2') ? 1 : 0, 1);
    // クールダウンで酔い度が下がると、後に使うカードのレベルも下がる: 酔い14 → CD Lv2 → 酔い6 → トゥーハンド Lv1
    const cd = lab({ P: 14, hand: [{ id: 'cooldown' }, { id: 'twohand' }] });
    check('クールダウン Lv2 → トゥーハンド Lv1', cd.includes('クールダウン Lv2 → トゥーハンド Lv1') ? 1 : 0, 1);
    // ピューキーキスは上限基準: 上限30で酔い28 → Lv3 (30-2)
    check('キス 酔い28/30 → Lv3', lab({ P: 28, Pmax: 30, hand: [{ id: 'kiss' }] }).includes('ピューキーキス Lv3') ? 1 : 0, 1);
  }
  // 19. 初回クイズの採点
  if (PG.gate) {
    const G = PG.gate;
    check('クイズ: 1・5・9 の答えは 3', G.answerOf([1, 5, 9]), 3);
    check('クイズ: 並び順で答えが変わらない (9・1・5)', G.answerOf([9, 1, 5]), 3);
    // 2・3・7: 2を見た→2 / 3を見た→min(3, 4.5)=3 / 7を見た→2.5 → (2+3+2.5)/3 = 2.5
    check('クイズ: 2・3・7 の答えは 2.5', G.answerOf([2, 3, 7]), 2.5);
    check('クイズ: "10/3" を 3.333… と読む', G.parseAnswer('10/3'), 10 / 3);
    check('クイズ: 全角 "３．５" を読む', G.parseAnswer('３．５'), 3.5);
    check('クイズ: "abc" は読めない', Number.isNaN(G.parseAnswer('abc')) ? 1 : 0, 1);
    // 1・2・9: 1→1 / 2→min(2,5)=2 / 9→1.5 → 4.5/3 = 1.5
    check('クイズ: 1・2・9 に "1.5" は正解', G.isCorrect([1, 2, 9], '1.5') ? 1 : 0, 1);
    check('クイズ: 1・2・9 に "3/2" は正解', G.isCorrect([1, 2, 9], '3/2') ? 1 : 0, 1);
    check('クイズ: 1・5・9 に "3.02" は不正解', G.isCorrect([1, 5, 9], '3.02') ? 1 : 0, 0);
    // 1/6 刻みの答え: 1・4・6 → 1 / min(4,3.5)=3.5 / min(6,2.5)=2.5 → 7/3
    check('クイズ: 1・4・6 に "2.33" は正解 (7/3)', G.isCorrect([1, 4, 6], '2.33') ? 1 : 0, 1);
    const qs = Array.from({ length: 200 }, () => G.makeQuestion());
    check('クイズ: 出題は1〜9の異なる3つ', qs.every((q) => q.length === 3 && new Set(q).size === 3 && q.every((v) => v >= 1 && v <= 9)) ? 1 : 0, 1);
  }
  // 15. 計算時間: 手札7枚 + チェンジ(4種の度数) が 3秒以内
  {
    const t0 = performance.now();
    E.analyze(
      base({
        P: 30, Pmax: 60, F: 20, Fmax: 40, drunk: 4, handLimit: 8,
        hand: [
          { id: 'check', lv: 2 }, { id: 'check', lv: 1 }, { id: 'blessing', lv: 1 }, { id: 'heavenhell', lv: 1 },
          { id: 'bell', lv: 2 }, { id: 'twohand', lv: 2 }, { id: 'cooldown', lv: 1 },
        ],
        rules: ['chaser', 'hellspirytus'],
      })
    );
    const ms = performance.now() - t0;
    check(`計算時間 ${Math.round(ms)}ms が 3000ms 以内`, ms <= 3000 ? 1 : 0, 1);
  }

  window.PG_TEST_RESULT = { pass, fail, out };
  const el = document.getElementById('out');
  if (el) {
    el.innerHTML =
      `<h2 id="summary" class="${fail ? 'ng' : 'ok'}">${pass} 件成功 / ${fail} 件失敗</h2>` +
      out
        .map((r) => `<div class="${r.ok ? 'ok' : 'ng'}">${r.ok ? '✔' : '✘'} ${r.name}: 実際 ${r.actual.toFixed(4)} / 期待 ${r.expected.toFixed(4)}</div>`)
        .join('');
  }
})();
