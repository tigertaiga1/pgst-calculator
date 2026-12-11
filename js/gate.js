/*
 * 初回の確率クイズ (ネタバレ防止)
 * 自分で攻略したい人がうっかり答えを見ないよう、初めて開いたときに1問出し、正解するまで計算画面を開かない。
 *
 * 問題: 度数 a・b・c のグラスから、Lv1 のチェック(ランダムな1杯の中身を見る)を使った後に1杯を選ぶ。
 *       最善手(自分が飲む度数の期待値が最小)を選ぶときの度数の期待値は？
 * 答え: 見たグラス r ごとに min(r, 残り2杯の平均) を取り、3通りを平均する
 */
(function () {
  'use strict';
  const PG = (window.PG = window.PG || {});
  const LS_KEY = 'pgst-gate-v1';

  /* ---------- 出題と採点 (DOMに依存しない) ---------- */
  function makeQuestion(rand = Math.random) {
    const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const values = [];
    while (values.length < 3) {
      const v = nums.splice(Math.floor(rand() * nums.length), 1)[0];
      values.push(v);
    }
    return values;
  }

  // 見たグラスごとの最善の選択
  function cases(values) {
    return values.map((r, i) => {
      const rest = values.filter((_, j) => j !== i);
      const restAvg = (rest[0] + rest[1]) / 2;
      return { seen: r, rest, restAvg, best: Math.min(r, restAvg), drinkSeen: r <= restAvg };
    });
  }

  function answerOf(values) {
    return cases(values).reduce((a, c) => a + c.best, 0) / 3;
  }

  // 「3」「3.33」「10/3」と全角数字を受け付ける。読めなければ NaN
  function parseAnswer(text) {
    const s = String(text || '')
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/[／]/g, '/')
      .replace(/[．。]/g, '.')
      .replace(/[－ー−]/g, '-')
      .replace(/\s+/g, '');
    if (!s) return NaN;
    const m = s.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    if (m) {
      const d = Number(m[2]);
      return d === 0 ? NaN : Number(m[1]) / d;
    }
    return /^-?\d+(\.\d+)?$|^-?\.\d+$/.test(s) ? Number(s) : NaN;
  }

  function isCorrect(values, text) {
    const x = parseAnswer(text);
    return Number.isFinite(x) && Math.abs(x - answerOf(values)) <= 0.01 + 1e-9;
  }

  // 1/2, 1/3, 1/6 刻みの値を分数で見せる
  function frac(x) {
    if (Math.abs(x - Math.round(x)) < 1e-9) return String(Math.round(x));
    for (const d of [2, 3, 6]) {
      const n = x * d;
      if (Math.abs(n - Math.round(n)) < 1e-9) return `${Math.round(n)}/${d}（≒${x.toFixed(2)}）`;
    }
    return x.toFixed(2);
  }

  function explain(values) {
    const lines = cases(values).map((c) => {
      const choice = c.drinkSeen
        ? `見た ${c.seen} を飲む`
        : `残りの ${c.rest[0]}・${c.rest[1]} から選ぶ（期待値 ${frac(c.restAvg)}）`;
      return `${c.seen} を見た（確率 1/3）→ ${choice}`;
    });
    const sum = cases(values).map((c) => frac(c.best).replace(/（.*）/, '')).join(' + ');
    lines.push(`期待値 = (${sum}) ÷ 3 = ${frac(answerOf(values))}`);
    return lines;
  }

  /* ---------- 画面 ---------- */
  const passed = () => {
    try {
      return localStorage.getItem(LS_KEY) === 'passed';
    } catch (e) {
      return false;
    }
  };

  function ensure(onPass) {
    if (passed()) {
      onPass();
      return;
    }
    const $ = (id) => document.getElementById(id);
    const gate = $('gate');
    const app = document.querySelector('.app');
    if (app) app.inert = true;
    gate.hidden = false;

    let values = makeQuestion();
    const show = () => {
      $('gateQ').innerHTML =
        `<div class="gate-glasses">${values.map((v) => `<span class="gate-glass">${v}</span>`).join('')}</div>` +
        `<p>度数 <b>${values.join('・')}</b> のグラスから、Lv1のチェックを使用した後に1杯を選ぶ。必ず最善手を選ぶとき、度数の期待値は？</p>` +
        `<p class="hint">チェックは、伏せた3杯のうちランダムな1杯の中身を見せます。最善手は、自分が飲む度数の期待値が一番小さくなる選び方です。</p>`;
      $('gateA').value = '';
      $('gateA').focus();
    };
    show();

    $('gateForm').onsubmit = (e) => {
      e.preventDefault();
      const text = $('gateA').value;
      const msg = $('gateMsg');
      if (!Number.isFinite(parseAnswer(text))) {
        msg.className = 'gate-msg ng';
        msg.textContent = '数字で入力してください（例: 3.5 または 7/2）';
        return;
      }
      if (isCorrect(values, text)) {
        try {
          localStorage.setItem(LS_KEY, 'passed');
        } catch (err) { /* 保存できない環境では毎回出題される */ }
        gate.hidden = true;
        if (app) app.inert = false;
        onPass();
        return;
      }
      msg.className = 'gate-msg ng';
      msg.innerHTML =
        `<b>不正解です。</b>前の問題（${values.join('・')}）の解き方:<ul>${explain(values).map((l) => `<li>${l}</li>`).join('')}</ul>数字を変えた新しい問題に答えてください。`;
      let next = makeQuestion();
      while (next.join() === values.join()) next = makeQuestion();
      values = next;
      show();
    };
  }

  PG.gate = { ensure, makeQuestion, answerOf, parseAnswer, isCorrect, explain, LS_KEY };
})();
