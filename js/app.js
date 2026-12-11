/* 画面: 入力の管理と結果の描画 */
(function () {
  'use strict';
  const { data, engine } = window.PG;
  const LS_KEY = 'pgst-calc-v1';
  const $ = (id) => document.getElementById(id);

  /* ---------- 状態 ---------- */
  function defaultState() {
    return {
      glasses: [
        { v: 1, id: 'hellmouth' },
        { v: 1, id: 'hellmouth' },
        { v: 5, id: 'hellquila' },
      ],
      P: 0, Pmax: 30, F: 0, Fmax: 30, handLimit: 5, drunk: 0,
      hand: [],
      rules: [],
      limitCard: 'check',
      settings: {
        changeCost: 10, changesUsed: 0, taxPerCard: 10, badbuzzMode: 'fixed',
        pool: { hellmouth: true, hellquila: true }, soul5: {}, astaquilaV: 10, showCoin: true,
        levelCap: {}, // カードごとの強化済みレベル上限 (未設定は MAX)
      },
      view: { sort: 'table', mode: 'list', metric: 'diff', selected: null },
    };
  }
  function load() {
    const d = defaultState();
    try {
      const s = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (!s) return d;
      return { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) }, view: { ...d.view, ...(s.view || {}) } };
    } catch (e) {
      return d;
    }
  }
  let state = load();
  const save = () => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch (e) { /* 保存できない環境では無視 */ }
  };

  let timer = null;
  function update() {
    save();
    clearTimeout(timer);
    timer = setTimeout(recompute, 80);
  }

  const n = (v, d = 0) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d);
  const fmt = (x, d = 1) => (Math.abs(x) < 0.05 && d === 1 ? '0.0' : x.toFixed(d));
  const smart = (x) => (Math.abs(x - Math.round(x)) < 0.05 ? String(Math.round(x)) : x.toFixed(1));
  const sign = (x, d = 1) => (x > 0.049 ? '+' : '') + fmt(x, d);
  const pct = (x) => (x * 100 < 0.5 && x > 0 ? '<1' : Math.round(x * 100)) + '%';
  const abvMult = () => (state.rules.includes('double') ? 2 : 1) * (state.rules.includes('triple') ? 3 : 1);

  /* ---------- ファムルール ---------- */
  function renderRules() {
    const sel = $('ruleAdd');
    sel.innerHTML =
      '<option value="">＋ ルールを追加…</option>' +
      data.rules
        .filter((r) => !state.rules.includes(r.id))
        .map((r) => `<option value="${r.id}">${r.name}（LEVEL ${r.levels}）</option>`)
        .join('');
    $('ruleChips').innerHTML = state.rules
      .map((id) => {
        const r = data.ruleById[id];
        return `<span class="chip rule" title="${r.desc}\n変更コスト ${r.cost}">${r.name}<button type="button" class="x" data-rm="${id}" aria-label="${r.name}を外す">×</button></span>`;
      })
      .join('');

    const ex = [];
    if (state.rules.includes('limit')) {
      ex.push(
        `<label>使えるカード <select id="limitCard">${data.cardOrder
          .filter((id) => !data.cards[id].passive)
          .map((id) => `<option value="${id}" ${state.limitCard === id ? 'selected' : ''}>${data.cards[id].name}</option>`)
          .join('')}</select></label>`
      );
    }
    if (state.rules.includes('astaquila')) {
      ex.push(`<label>アスタキーラの度数 <input type="number" id="astaV" value="${state.settings.astaquilaV}"></label>`);
    }
    $('ruleExtra').innerHTML = ex.join('');
    const lc = $('limitCard');
    if (lc) lc.onchange = () => { state.limitCard = lc.value; update(); };
    const av = $('astaV');
    if (av) av.oninput = () => { setAstaquila(n(av.value)); };

    const m = abvMult();
    $('multHint').textContent = m > 1 ? `度数は基本値で入力（計算は×${m}）` : '度数は基本値で入力';
  }
  $('ruleAdd').onchange = (e) => {
    const id = e.target.value;
    if (!id) return;
    state.rules.push(id);
    if (id === 'astaquila') state.settings.astaquilaV = Math.floor(n(state.F));
    renderRules();
    renderHand();
    update();
  };
  $('ruleChips').onclick = (e) => {
    const id = e.target.dataset && e.target.dataset.rm;
    if (!id) return;
    state.rules = state.rules.filter((r) => r !== id);
    renderRules();
    renderHand();
    update();
  };
  function setAstaquila(v) {
    state.settings.astaquilaV = v;
    state.glasses.forEach((g) => { if (g.id === 'astaquila') g.v = v; });
    syncGlassInputs();
    update();
  }

  /* ---------- グラス ---------- */
  function drinkOptions() {
    const groups = [
      ['基本', (d) => d.kind === 'base'],
      ['ハウススペシャル', (d) => d.kind === 'special'],
      ['ルールで出現', (d) => d.kind === 'rule'],
    ];
    return groups
      .map(([label, f]) => `<optgroup label="${label}">${data.drinks
        .filter(f)
        .map((d) => `<option value="${d.id}">${d.name}（${d.abv === null ? 'X' : d.abv}）</option>`)
        .join('')}</optgroup>`)
      .join('');
  }
  function drinkForValue(v, currentId) {
    const cur = data.drinkById[currentId];
    if (cur && cur.abv === v) return currentId;
    const cands = data.drinks.filter((d) => d.abv === v);
    if (!cands.length) return 'astaquila';
    const unlocked = cands.find((d) => d.kind === 'rule' || d.kind === 'base' ? true : state.settings.pool[d.id]);
    const base = cands.find((d) => d.kind === 'base');
    return (base || unlocked || cands[0]).id;
  }
  function cardOfDrink(id) {
    const d = data.drinkById[id];
    if (!d || !d.card) return '';
    return d.card === 'basic' ? '→ 基本カード' : '→ ' + data.cards[d.card].name;
  }
  function buildGlasses() {
    $('glasses').innerHTML = [0, 1, 2]
      .map((i) => `<div class="glass">
          <input type="number" id="gv${i}" inputmode="numeric" aria-label="グラス${i + 1}の度数">
          <select id="gd${i}" aria-label="グラス${i + 1}のお酒">${drinkOptions()}</select>
          <div class="card-of" id="gc${i}"></div>
        </div>`)
      .join('');
    [0, 1, 2].forEach((i) => {
      $('gv' + i).oninput = (e) => {
        if (e.target.value === '' || e.target.value === '-') return;
        const v = n(e.target.value);
        const g = state.glasses[i];
        g.v = v;
        g.id = drinkForValue(v, g.id);
        $('gd' + i).value = g.id;
        $('gc' + i).textContent = cardOfDrink(g.id);
        update();
      };
      $('gd' + i).onchange = (e) => {
        const g = state.glasses[i];
        g.id = e.target.value;
        const d = data.drinkById[g.id];
        g.v = d.abv === null ? n(state.settings.astaquilaV) : d.abv;
        syncGlassInputs();
        update();
      };
    });
  }
  function syncGlassInputs() {
    state.glasses.forEach((g, i) => {
      if (document.activeElement !== $('gv' + i)) $('gv' + i).value = g.v;
      $('gd' + i).value = g.id;
      $('gc' + i).textContent = cardOfDrink(g.id);
    });
  }

  /* ---------- 酔い度など ---------- */
  const statusFields = ['P', 'Pmax', 'F', 'Fmax', 'handLimit', 'drunk'];
  function bindStatus() {
    statusFields.forEach((k) => {
      $(k).value = state[k];
      $(k).oninput = (e) => {
        state[k] = n(e.target.value, state[k]);
        renderHand();
        update();
      };
    });
  }

  /* ---------- 手札 ---------- */
  // 酩酊トリックのレベルは酔い度から自動で決まる。生成カード(悪魔の肝臓・悪酔い)だけ手動でレベルを選ぶ
  const isPassive = (id) => !!data.cards[id].passive;
  const cardKey = (c) => (isPassive(c.id) ? c.id + '@' + c.lv : c.id);
  function buildCardAdd() {
    $('cardAdd').innerHTML = data.cardOrder.map((id) => `<option value="${id}">${data.cards[id].name}</option>`).join('');
    $('cardLv').innerHTML = [1, 2, 3, 4].map((lv) => `<option value="${lv}">${data.levelLabel(lv)}</option>`).join('');
    const syncLv = () => { $('cardLv').hidden = !isPassive($('cardAdd').value); };
    $('cardAdd').onchange = syncLv;
    syncLv();
    $('cardAddBtn').onclick = () => {
      const id = $('cardAdd').value;
      state.hand.push(isPassive(id) ? { id, lv: n($('cardLv').value, 1) } : { id });
      renderHand();
      update();
    };
  }
  function renderHand() {
    const fog = state.rules.includes('brainfog');
    const limitOn = state.rules.includes('limit');
    const P = n(state.P);
    const Pmax = n(state.Pmax, 30);
    $('handChips').innerHTML = state.hand
      .map((c, i) => {
        const def = data.cards[c.id];
        const key = cardKey(c);
        let lv, lvText, rq;
        if (def.passive) {
          lv = c.lv;
          lvText = data.levelLabel(lv);
          rq = '手札にあるだけで有効';
        } else {
          const cap = n(state.settings.levelCap[c.id], 4);
          lv = engine.levelAt(c.id, P, Pmax, fog, cap);
          lvText = lv ? `${data.levelLabel(lv)}（自動）` : '使用不可';
          const next = lv < cap ? engine.reqOf(c.id, lv + 1, Pmax, fog) : null;
          rq = next === null ? (cap < 4 ? `強化上限 ${data.levelLabel(cap)}` : '最大レベル') : `次の${data.levelLabel(lv + 1)}: 酔い ${next}`;
        }
        const blocked = !def.passive && (!lv || (limitOn && c.id !== state.limitCard));
        const cls = ['card', def.passive ? 'passive' : '', blocked ? 'unusable' : '', state.view.selected === key ? 'sel' : ''].join(' ');
        const desc = lv ? def.desc[lv - 1] : def.desc[0];
        return `<div class="${cls}" data-key="${key}" title="${desc}">
            <button type="button" class="x" data-rm="${i}" aria-label="${def.name}を外す">×</button>
            <span class="nm">${def.name}</span>
            <span class="lv">${lvText}</span>
            <span class="rq">${rq}</span>
          </div>`;
      })
      .join('');
    const over = state.hand.length > n(state.handLimit, 99);
    $('handCount').textContent = `${state.hand.length} / ${state.handLimit}${over ? '（上限超過）' : ''}`;
  }
  $('handChips').onclick = (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      const removed = state.hand.splice(Number(rm.dataset.rm), 1)[0];
      if (removed && state.view.selected === cardKey(removed) &&
        !state.hand.some((c) => cardKey(c) === cardKey(removed))) state.view.selected = null;
      renderHand();
      update();
      return;
    }
    const card = e.target.closest('.card');
    if (!card) return;
    state.view.selected = state.view.selected === card.dataset.key ? null : card.dataset.key;
    renderHand();
    renderResults();
    save();
    const first = document.querySelector('.res.sel');
    if (first) first.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /* ---------- 結果 ---------- */
  let analysis = null;
  let lastMs = 0;
  let pendingChange = false;
  let runId = 0;
  function engineInput() {
    return {
      glasses: state.glasses,
      P: state.P, Pmax: state.Pmax, F: state.F, Fmax: state.Fmax,
      handLimit: state.handLimit, drunk: state.drunk,
      hand: state.hand, rules: state.rules, limitCard: state.limitCard,
      settings: state.settings,
    };
  }
  function showError(err) {
    console.error(err);
    analysis = null;
    $('results').innerHTML = `<div class="res danger">計算中にエラーが発生しました: ${String(err.message || err)}</div>`;
  }
  // 今のテーブルを先に計算して表示し、チェンジとテーブル一覧は後から計算する
  function recompute() {
    const id = ++runId;
    const input = JSON.parse(JSON.stringify(engineInput()));
    const t0 = performance.now();
    try {
      analysis = Object.assign(engine.analyzeCurrent(input), { change: null, tableList: [] });
    } catch (err) {
      return showError(err);
    }
    pendingChange = true;
    lastMs = performance.now() - t0;
    renderResults();
    setTimeout(() => {
      if (id !== runId) return; // 入力が変わっていれば古い計算は捨てる
      const t1 = performance.now();
      try {
        Object.assign(analysis, engine.analyzeChange(input));
      } catch (err) {
        return showError(err);
      }
      pendingChange = false;
      lastMs += performance.now() - t1;
      renderResults();
    }, 30);
  }

  function badges(s) {
    const b = [];
    if (s.win > 0.001) b.push(`<span class="badge win">ファム撃破 ${pct(s.win)}</span>`);
    if (s.ok > 0.001) b.push(`<span class="badge ok">オーバーキル ${pct(s.ok)}</span>`);
    if (s.lose > 0.001) b.push(`<span class="badge lose">自分が吐く ${pct(s.lose)}</span>`);
    if (s.draw > 0.001) b.push(`<span class="badge draw">引き分け ${pct(s.draw)}</span>`);
    return b.join('');
  }
  function evHtml(s) {
    const ev = s.df - s.dp;
    const cls = ev > 0.049 ? 'pos' : ev < -0.049 ? 'neg' : 'zero';
    if (state.view.metric === 'end') {
      const fPct = (s.fEnd / n(state.Fmax, 30)) * 100;
      return `<span class="res-ev ${cls}" title="ターン終了後のファムの酔い">ファム ${fmt(fPct, 0)}%</span>`;
    }
    return `<span class="res-ev ${cls}" title="ファムの酔い% − 自分の酔い%">${sign(ev)}%</span>`;
  }
  function subHtml(s, coins) {
    const parts = [];
    if (state.view.metric === 'end') {
      const pPct = (s.pEnd / Math.max(1, s.pMaxEnd)) * 100;
      parts.push(`<span class="fe">ファム ${fmt(s.fEnd)} / ${state.Fmax}</span>`);
      parts.push(`<span class="me">自分 ${fmt(s.pEnd)} / ${smart(s.pMaxEnd)}（${fmt(pPct, 0)}%）</span>`);
    } else {
      parts.push(`<span class="me">自分 ${sign(s.dp)}%</span>`);
      parts.push(`<span class="fe">ファム ${sign(s.df)}%</span>`);
    }
    const ev = s.df - s.dp;
    parts.push(
      coins > 0
        ? `<span class="coin">コイン ${smart(coins)} ・ ${sign(ev / coins, 2)}%/枚</span>`
        : `<span class="coin">コイン 0</span>`
    );
    return `<div class="res-sub">${parts.join('')}${badges(s)}</div>`;
  }
  function itemHtml(item, rank, opt = {}) {
    const s = item.stats;
    const cls = ['res', item.type === 'change' ? 'change' : '', opt.current ? 'current' : ''];
    if (s.win >= 0.5) cls.push('kill');
    else if (s.lose >= 0.5) cls.push('danger');
    if (state.view.selected && item.keys.includes(state.view.selected)) cls.push('sel');
    const notes = item.notes && item.notes.length ? `<div class="res-note">${item.notes.join(' / ')}</div>` : '';
    const label = opt.labelHtml || item.label;
    return `<div class="${cls.join(' ')}">
        <div class="res-top"><span class="res-label"><span class="res-rank">${rank}.</span>${label}</span>${evHtml(s)}</div>
        ${subHtml(s, item.coins)}${notes}
      </div>`;
  }

  function renderSummary() {
    const parts = [];
    const pp = (n(state.P) / Math.max(1, n(state.Pmax, 30))) * 100;
    const fp = (n(state.F) / Math.max(1, n(state.Fmax, 30))) * 100;
    parts.push(`自分 ${state.P}/${state.Pmax}（${fmt(pp, 0)}%） ・ ファム ${state.F}/${state.Fmax}（${fmt(fp, 0)}%）`);
    if (analysis && analysis.invalid.length) {
      parts.push(`<span class="warn">使えないカード: ${analysis.invalid.map((x) => x.reason).join('、')}</span>`);
    }
    if (state.view.mode === 'tables') parts.push('お酒の種類は考えず、度数だけで計算しています');
    if (pendingChange && (state.view.mode === 'tables' || state.view.sort === 'change')) parts.push('チェンジ後の期待値を計算中…');
    if (lastMs > 400) parts.push(`計算時間 ${Math.round(lastMs)}ms`);
    $('summary').innerHTML = parts.join('<br>');
  }

  function renderResults() {
    document.querySelectorAll('.seg').forEach((seg) => {
      const key = { segSort: 'sort', segMode: 'mode', segMetric: 'metric' }[seg.id];
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', state.view[key] === b.dataset.v));
    });
    document.body.classList.toggle('hide-coin', !state.settings.showCoin);
    renderSummary();
    if (!analysis) return;

    if (state.view.mode === 'tables') {
      const cur = state.glasses.map((g) => n(g.v)).sort((a, b) => a - b).join(',');
      const rows = analysis.tableList
        .filter((t) => t.best)
        .map((t, i) => {
          const isCur = t.vals.join(',') === cur;
          const item = { ...t.best, type: 'table', notes: [] };
          const labelHtml = `<span class="tbl-vals">${t.vals.join('-')}</span><span class="tbl-best">出現 ${pct(t.prob)}${isCur ? ' ・ 現在' : ''}<br>${t.best.label}</span>`;
          return itemHtml(item, i + 1, { current: isCur, labelHtml });
        });
      $('results').innerHTML =
        rows.join('') ||
        (pendingChange ? '' : '<div class="hint">チェンジで出るお酒がありません（設定で解放済みのお酒を選んでください）</div>');
      return;
    }

    let items = analysis.results.slice();
    if (state.view.sort === 'change' && analysis.change) items.push(analysis.change);
    items.sort((a, b) => b.stats.u - a.stats.u);
    $('results').innerHTML = items.map((it, i) => itemHtml(it, i + 1)).join('');
  }

  function bindSegments() {
    const map = { segSort: 'sort', segMode: 'mode', segMetric: 'metric' };
    Object.entries(map).forEach(([id, key]) => {
      $(id).onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        state.view[key] = b.dataset.v;
        save();
        renderResults();
      };
    });
  }

  /* ---------- 設定 ---------- */
  function renderPool() {
    const rows = data.drinks
      .filter((d) => d.kind !== 'rule')
      .map((d) => `<span>${d.name}（${d.abv}）${d.soul ? `<span class="hint"> ${d.soul}</span>` : ''}</span>
        <input type="checkbox" data-pool="${d.id}" ${state.settings.pool[d.id] ? 'checked' : ''} aria-label="${d.name}を解放済みにする">
        <input type="checkbox" data-soul5="${d.id}" ${state.settings.soul5[d.id] ? 'checked' : ''} aria-label="${d.name}の出現率2倍">`)
      .join('');
    $('sPool').innerHTML = `<span class="h">お酒</span><span class="h">解放</span><span class="h">魂Ⅴ</span>${rows}`;
  }
  function renderLevelCap() {
    $('sLevelCap').innerHTML = data.cardOrder
      .filter((id) => !isPassive(id))
      .map((id) => {
        const cap = n(state.settings.levelCap[id], 4);
        const opts = [1, 2, 3, 4].map((lv) => `<option value="${lv}" ${cap === lv ? 'selected' : ''}>${data.levelLabel(lv)}</option>`).join('');
        return `<label>${data.cards[id].name}<select data-cap="${id}">${opts}</select></label>`;
      })
      .join('');
  }
  function bindSettings() {
    const dlg = $('settings');
    $('btnSettings').onclick = () => {
      $('sChangeCost').value = state.settings.changeCost;
      $('sChangesUsed').value = state.settings.changesUsed;
      $('sTax').value = state.settings.taxPerCard;
      $('sShowCoin').checked = !!state.settings.showCoin;
      $('sBadbuzz').value = state.settings.badbuzzMode;
      renderPool();
      renderLevelCap();
      dlg.showModal();
    };
    const num = (id, key) => {
      $(id).oninput = (e) => {
        state.settings[key] = n(e.target.value, 0);
        update();
      };
    };
    num('sChangeCost', 'changeCost');
    num('sChangesUsed', 'changesUsed');
    num('sTax', 'taxPerCard');
    $('sShowCoin').onchange = (e) => {
      state.settings.showCoin = e.target.checked;
      save();
      renderResults();
    };
    $('sBadbuzz').onchange = (e) => {
      state.settings.badbuzzMode = e.target.value;
      update();
    };
    $('sPool').onchange = (e) => {
      const t = e.target;
      if (t.dataset.pool) state.settings.pool[t.dataset.pool] = t.checked;
      if (t.dataset.soul5) state.settings.soul5[t.dataset.soul5] = t.checked;
      update();
    };
    $('sLevelCap').onchange = (e) => {
      const id = e.target.dataset.cap;
      if (!id) return;
      state.settings.levelCap[id] = n(e.target.value, 4);
      renderHand();
      update();
    };
    // confirm() は公開先のサンドボックスで使えないため、ボタンの二度押しで確認する
    let resetArmed = false;
    let resetTimer = null;
    const resetBtn = $('sReset');
    const disarm = () => {
      resetArmed = false;
      resetBtn.textContent = '入力を全部リセット';
    };
    resetBtn.onclick = () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = 'もう一度押すとリセット';
        clearTimeout(resetTimer);
        resetTimer = setTimeout(disarm, 4000);
        return;
      }
      clearTimeout(resetTimer);
      disarm();
      state = defaultState();
      dlg.close();
      init();
    };
    dlg.addEventListener('close', disarm);
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  }

  /* ---------- 起動 ---------- */
  function init() {
    buildGlasses();
    syncGlassInputs();
    bindStatus();
    renderRules();
    renderHand();
    save();
    recompute();
  }
  // URL の末尾に #demo を付けるとサンプルの状況を読み込む
  function loadDemo() {
    const demoView = location.hash.split(':')[1];
    state = defaultState();
    Object.assign(state, {
      P: 14, Pmax: 30, F: 22, Fmax: 30, drunk: 6,
      hand: [
        { id: 'check' },
        { id: 'blessing' },
        { id: 'twohand' },
        { id: 'breakthrough' },
        { id: 'cooldown' },
      ],
      rules: ['double'],
    });
    state.settings.pool = { hellmouth: true, hellquila: true, mammotreau: true, satavodka: true };
    if (demoView === 'tables') state.view.mode = 'tables';
    if (demoView === 'change') state.view.sort = 'change';
    if (demoView === 'end') state.view.metric = 'end';
    try {
      history.replaceState(null, '', location.pathname);
    } catch (e) { /* サンドボックスで使えない場合は URL に #demo が残るだけ */ }
  }

  function start() {
    if (location.hash.startsWith('#demo')) loadDemo();
    buildCardAdd();
    bindSegments();
    bindSettings();
    init();
  }

  // 初回の確率クイズに正解するまで、計算画面は描画も計算もしない
  PG.gate.ensure(start);
})();
