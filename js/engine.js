/*
 * PUKEY GODDESS SHOT TRICK 期待値計算エンジン (DOMに依存しない)
 *
 * モデル:
 *  - 勝負を選ぶとグラス3つが伏せてシャッフルされる → 並びは 3! = 6 通りが等確率
 *  - 酩酊トリックを使う → プレイヤーが1杯選ぶ → ファムは残りから等確率で1杯選ぶ
 *  - 盤面の可能性(ありえる並びの集合)を持ちながら、決定(どこをチェック/祝福/飲むか)と
 *    確率(チェックの結果、カードの成否、コイントス、ファムの選択)を交互にたどる期待値の木で計算する
 *  - 決定の基準(効用) = 期待%差 + 1000×(勝つ確率 - 負ける確率) + 50×オーバーキル確率
 *  - 酔い% は「酔い度 / 酔い度上限」。上限の変化(クールダウン等)も%の変化に含まれる
 */
(function () {
  'use strict';
  const PG = (window.PG = window.PG || {});
  const D = () => PG.data;

  const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const ALL_PERMS = [0, 1, 2, 3, 4, 5];
  const POS = [0, 1, 2];
  const KEYS = ['u', 'dp', 'df', 'win', 'lose', 'draw', 'ok', 'pEnd', 'fEnd', 'pMaxEnd'];

  const zero = () => ({ u: 0, dp: 0, df: 0, win: 0, lose: 0, draw: 0, ok: 0, pEnd: 0, fEnd: 0, pMaxEnd: 0 });
  function addTo(acc, s, w) {
    for (const k of KEYS) acc[k] += s[k] * w;
    return acc;
  }
  const others = (p) => POS.filter((i) => i !== p);
  const EPS = 1e-9;

  /* ---------- 入力の正規化 ---------- */
  function buildCtx(input) {
    const r = new Set(input.rules || []);
    const abvMult = (r.has('double') ? 2 : 1) * (r.has('triple') ? 3 : 1);
    const s = input.settings || {};
    const cards = D().cards;
    let basePassive = 0; // 自分が1杯飲むごとの上昇量補正
    for (const c of input.hand || []) {
      if (c.id === 'liver') basePassive -= cards.liver.values[c.lv - 1];
      if (c.id === 'badbuzz') basePassive += s.badbuzzMode === 'level' ? cards.badbuzz.values[c.lv - 1] : 1;
    }
    return {
      r,
      abvMult,
      coinMult: abvMult,
      P: num(input.P, 0),
      Pmax: Math.max(1, num(input.Pmax, 30)),
      F: num(input.F, 0),
      Fmax: Math.max(1, num(input.Fmax, 30)),
      handLimit: num(input.handLimit, 5),
      drunk: num(input.drunk, 0),
      hand: input.hand || [],
      limitCard: input.limitCard || null,
      basePassive,
      changeCost: num(s.changeCost, 0),
      changesUsed: num(s.changesUsed, 0),
      taxPerCard: num(s.taxPerCard, 0),
      levelCap: s.levelCap || {},
      pool: s.pool || {},
      soul5: s.soul5 || {},
      astaquilaV: num(s.astaquilaV, 0),
    };
  }
  function num(v, d) {
    const n = Number(v);
    return Number.isFinite(n) ? n : d;
  }

  /* ---------- カードの組み合わせ(行動)の列挙 ---------- */
  const PHASE = { check: 0, heavenhell: 1, blessing: 2, doping: 3, reset: 3, cooldown: 4 };
  const phaseOf = (c) => (D().cards[c.id].ending ? 9 : PHASE[c.id]);

  function reqOf(id, lv, Pmax, fog) {
    const def = D().cards[id];
    if (def.passive) return 0;
    const base = def.relMax ? Pmax - def.relMax[lv - 1] : def.req[lv - 1];
    return base + (fog ? 20 : 0);
  }

  // 酔い度 P のときに使えるレベル(必要酔い度を満たす最高レベル、強化済み上限まで)。使えなければ 0
  function levelAt(id, P, Pmax, fog, cap) {
    const top = Math.max(1, Math.min(4, cap || 4));
    for (let lv = top; lv >= 1; lv--) if (P >= reqOf(id, lv, Pmax, fog)) return lv;
    return 0;
  }

  // 酩酊トリック(生成カード以外)はレベルを持たず、使う瞬間の酔い度でレベルが決まる
  function enumeratePlans(ctx) {
    const groups = new Map();
    for (const c of ctx.hand) {
      const def = D().cards[c.id];
      if (!def || def.passive) continue;
      if (ctx.r.has('limit') && ctx.limitCard && c.id !== ctx.limitCard) continue;
      if (!groups.has(c.id)) groups.set(c.id, { id: c.id, n: 0 });
      groups.get(c.id).n++;
    }
    const gs = [...groups.values()];
    const out = [];
    const cur = [];
    (function rec(i, endings) {
      if (i === gs.length) {
        out.push(cur.slice());
        return;
      }
      const g = gs[i];
      const isEnd = !!D().cards[g.id].ending;
      const maxN = isEnd ? Math.min(g.n, 1 - endings) : g.n;
      for (let n = 0; n <= maxN; n++) {
        for (let j = 0; j < n; j++) cur.push({ id: g.id });
        rec(i + 1, endings + (isEnd ? n : 0));
        cur.length -= n;
      }
    })(0, 0);
    return out;
  }

  // 使う順に並べ、必要酔い度を確認し、盤面に関係しない効果を先に処理する
  function preparePlan(ctx, chosen) {
    const C = D().cards;
    const order = chosen.slice().sort((a, b) => phaseOf(a) - phaseOf(b));
    let P = ctx.P;
    let Pmax = ctx.Pmax;
    let passive = ctx.basePassive;
    const fog = ctx.r.has('brainfog');
    const board = [];
    const notes = [];
    const seq = [];
    let ending = null;
    let handAfter = ctx.hand.length - order.length;
    for (const o of order) {
      const lv = levelAt(o.id, P, Pmax, fog, ctx.levelCap[o.id]);
      if (!lv) return { invalid: true, reason: `${C[o.id].name}（必要酔い度 ${reqOf(o.id, 1, Pmax, fog)}）` };
      const c = { id: o.id, lv };
      seq.push(c);
      switch (c.id) {
        case 'check':
        case 'heavenhell':
        case 'blessing':
          board.push(c);
          break;
        case 'cooldown':
          P = Math.max(0, P - C.cooldown.reduce[c.lv - 1]);
          Pmax -= C.cooldown.maxDown[c.lv - 1];
          break;
        case 'doping': {
          const cap = Math.max(0, ctx.handLimit - handAfter);
          const n = Math.min(ctx.drunk, cap);
          passive -= n * C.liver.values[c.lv - 1];
          handAfter += n;
          notes.push(`悪魔の肝臓${D().levelLabel(c.lv)}×${n}枚 (次ターンも1杯ごと-${n * C.liver.values[c.lv - 1]})`);
          break;
        }
        case 'reset':
          notes.push('手札入れ替え: 盤面への効果なし(将来の価値は未計算)');
          break;
        default:
          ending = c;
      }
    }
    const coins = ctx.r.has('tricktax') ? seq.length * ctx.taxPerCard * ctx.coinMult : 0;
    return { seq, P0: P, Pmax0: Pmax, passive, board, ending, notes, coins };
  }

  /* ---------- 終局の評価 ---------- */
  function terminal(ctx, plan, pGain, fGain, pAbv, fAbv) {
    let pMaxEnd = plan.Pmax0;
    if (ctx.r.has('femmeblessing') && !(pAbv > fAbv)) pMaxEnd -= 10;
    const pEnd = Math.max(0, plan.P0 + pGain);
    let fEnd = Math.max(0, ctx.F + fGain);
    let fOver = fEnd >= ctx.Fmax;
    const overkill = fEnd >= ctx.Fmax + 10;
    if (ctx.r.has('lastcall') && fOver && !overkill) {
      fEnd = ctx.Fmax - 6;
      fOver = false;
    }
    const pOver = pMaxEnd <= 0 || pEnd >= pMaxEnd;
    const win = fOver && !pOver ? 1 : 0;
    const lose = pOver && !fOver ? 1 : 0;
    const draw = pOver && fOver ? 1 : 0;
    const ok = win && overkill ? 1 : 0;
    const dp = (pEnd / Math.max(1, pMaxEnd) - ctx.P / ctx.Pmax) * 100;
    const df = (fEnd / ctx.Fmax - ctx.F / ctx.Fmax) * 100;
    const u = df - dp + 1000 * (win - lose) + 50 * ok;
    return { u, dp, df, win, lose, draw, ok, pEnd, fEnd, pMaxEnd };
  }

  /* ---------- 1つの行動を、ある1つのグラステーブルで解く ---------- */
  // table: [v0, v1, v2] (ルール倍率適用済みの度数)
  function solvePlan(ctx, table, plan) {
    const C = D().cards;
    const memo = new Map();
    const decree = ctx.r.has('decree');
    const fv = (v) => (decree ? -v : v);
    const V = (pi, pos, mods) => {
      const m = mods[pos];
      return (m.rep !== null ? m.rep : table[PERMS[pi][pos]]) * m.mult;
    };
    const obsKey = (pi, pos, mods) => (mods[pos].rep !== null ? 'R' : String(table[PERMS[pi][pos]]));

    function reveal(bel, mods, pos) {
      const groups = new Map();
      for (const pi of bel) {
        const k = obsKey(pi, pos, mods);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(pi);
      }
      return [...groups.values()].map((b) => ({ w: b.length / bel.length, bel: b }));
    }

    function solve(step, bel, mods, known) {
      const key = step + '|' + bel.join(',') + '|' + mods.map((m) => m.rep + 'x' + m.mult).join(',') + '|' + known.join('');
      const hit = memo.get(key);
      if (hit) return hit;
      let res;
      if (step === plan.board.length) {
        res = finalPhase(bel, mods);
      } else {
        const c = plan.board[step];
        res = null;
        if (c.id === 'check') {
          const cand = POS.filter((i) => !known[i]);
          if (!cand.length) res = solve(step + 1, bel, mods, known);
          const extraP = C.check.extra[c.lv - 1];
          for (const pos of cand) {
            const s = zero();
            for (const g of reveal(bel, mods, pos)) {
              const k2 = known.slice();
              k2[pos] = true;
              const rest = POS.filter((i) => !k2[i]);
              if (extraP > 0 && rest.length) {
                addTo(s, solve(step + 1, g.bel, mods, k2), g.w * (1 - extraP));
                for (const pos2 of rest) {
                  for (const g2 of reveal(g.bel, mods, pos2)) {
                    const k3 = k2.slice();
                    k3[pos2] = true;
                    addTo(s, solve(step + 1, g2.bel, mods, k3), (g.w * extraP * g2.w) / rest.length);
                  }
                }
              } else {
                addTo(s, solve(step + 1, g.bel, mods, k2), g.w);
              }
            }
            if (!res || s.u > res.u + EPS) res = s;
          }
        } else if (c.id === 'heavenhell') {
          // Lv1: コイントスで50%ずつ / Lv2以上: お水かヘルスピリタスを自分で選べる
          const choose = c.lv >= 2;
          for (const pos of POS) {
            const branch = [D().WATER, D().HELLSPIRYTUS].map((base) => {
              const m2 = mods.map((m) => ({ ...m }));
              m2[pos] = { rep: base * ctx.abvMult, mult: 1 };
              const k2 = known.slice();
              k2[pos] = true;
              return solve(step + 1, bel, m2, k2);
            });
            let s;
            if (choose) {
              s = branch[0].u >= branch[1].u ? branch[0] : branch[1];
            } else {
              s = zero();
              addTo(s, branch[0], 0.5);
              addTo(s, branch[1], 0.5);
            }
            if (!res || s.u > res.u + EPS) res = s;
          }
        } else if (c.id === 'blessing') {
          const mult = C.blessing.mult[c.lv - 1];
          for (const pos of POS) {
            const m2 = mods.map((m) => ({ ...m }));
            m2[pos].mult *= mult;
            const s = solve(step + 1, bel, m2, known);
            if (!res || s.u > res.u + EPS) res = s;
          }
        }
      }
      memo.set(key, res);
      return res;
    }

    function finalPhase(bel, mods) {
      const n = bel.length;
      const e = plan.ending;
      const pm = plan.passive;
      const T = (pg, fg, pa, fa) => terminal(ctx, plan, pg, fg, pa, fa);
      let best = null;
      const consider = (s) => {
        if (!best || s.u > best.u + EPS) best = s;
      };
      const eid = e ? e.id : null;

      if (eid === null || eid === 'kiss' || eid === 'bell') {
        const sp = eid === 'bell' ? C.bell.success[e.lv - 1] : 0;
        for (const p of POS) {
          const s = zero();
          for (const pi of bel) {
            const vp = V(pi, p, mods);
            const os = others(p).map((q) => V(pi, q, mods));
            const pg = vp + pm;
            if (eid === 'kiss') {
              for (const vq of os) addTo(s, T(0, fv(vq) + pg, vp, vq), 0.5 / n);
            } else {
              if (sp > 0) addTo(s, T(pg, fv(os[0]) + fv(os[1]), vp, Math.max(os[0], os[1])), sp / n);
              if (sp < 1) for (const vq of os) addTo(s, T(pg, fv(vq), vp, vq), ((1 - sp) * 0.5) / n);
            }
          }
          consider(s);
        }
      } else if (eid === 'twohand') {
        const h = C.twohand.half[e.lv - 1];
        for (const leave of POS) {
          const s = zero();
          for (const pi of bel) {
            const [a, b] = others(leave).map((q) => V(pi, q, mods));
            const vf = V(pi, leave, mods);
            const raw = a + b + 2 * pm;
            if (h > 0) addTo(s, T(raw / 2, fv(vf), Math.max(a, b), vf), h / n);
            addTo(s, T(raw, fv(vf), Math.max(a, b), vf), (1 - h) / n);
          }
          consider(s);
        }
      } else if (eid === 'breakthrough') {
        for (const br of POS) {
          const s = zero();
          for (const pi of bel) {
            for (const q of others(br)) {
              const vq = V(pi, q, mods);
              addTo(s, T(0, fv(vq), -Infinity, vq), 0.5 / n);
            }
          }
          consider(s);
        }
      }
      return best;
    }

    const initMods = [0, 1, 2].map(() => ({ rep: null, mult: 1 }));
    return solve(0, ALL_PERMS, initMods, [false, false, false]);
  }

  /* ---------- 行動のラベル ---------- */
  function planLabel(seq) {
    if (!seq.length) return 'カードを使わずに飲む';
    return seq.map((c) => `${D().cards[c.id].name} ${D().levelLabel(c.lv)}`).join(' → ');
  }

  /* ---------- 1テーブルの全行動 ---------- */
  function evaluateTable(ctx, values) {
    const table = values.map((v) => v * ctx.abvMult);
    const results = [];
    const invalid = [];
    for (const chosen of enumeratePlans(ctx)) {
      const plan = preparePlan(ctx, chosen);
      if (plan.invalid) {
        if (chosen.length === 1) invalid.push({ card: chosen[0], reason: plan.reason });
        continue;
      }
      const stats = solvePlan(ctx, table, plan);
      results.push({
        type: 'play',
        label: planLabel(plan.seq),
        cards: plan.seq,
        keys: plan.seq.map((c) => c.id),
        notes: plan.notes,
        coins: plan.coins,
        stats,
      });
    }
    results.sort((a, b) => b.stats.u - a.stats.u);
    return { results, invalid };
  }

  /* ---------- チェンジ後に出る酒の分布 ---------- */
  function poolDrinks(ctx) {
    const byId = D().drinkById;
    let ids;
    if (ctx.r.has('armageddon')) {
      ids = ['water', 'hellspirytus'];
    } else {
      ids = Object.keys(ctx.pool).filter((id) => ctx.pool[id] && byId[id] && byId[id].kind !== 'rule');
      if (ctx.r.has('chaser')) ids.push('water');
      if (ctx.r.has('hellspirytus')) ids.push('hellspirytus');
      if (ctx.r.has('astaquila')) ids.push('astaquila');
    }
    const valueOf = (id) => (id === 'astaquila' ? ctx.astaquilaV : byId[id].abv);
    let list = ids.map((id) => ({ id, v: valueOf(id), w: ctx.soul5[id] ? 2 : 1 }));
    if (ctx.r.has('suddendeath') && !ctx.r.has('armageddon')) list = list.filter((d) => d.v >= 5);
    return list;
  }

  function valueDist(ctx) {
    const list = poolDrinks(ctx);
    const total = list.reduce((a, d) => a + d.w, 0);
    const m = new Map();
    for (const d of list) m.set(d.v, (m.get(d.v) || 0) + d.w / total);
    return [...m.entries()].map(([v, p]) => ({ v, p })).sort((a, b) => a.v - b.v);
  }

  // 各グラスが独立に分布から選ばれると仮定し、度数の組(順不同)ごとの確率を返す
  function tableDist(dist) {
    const m = new Map();
    for (const a of dist)
      for (const b of dist)
        for (const c of dist) {
          const vals = [a.v, b.v, c.v].sort((x, y) => x - y);
          const k = vals.join(',');
          if (!m.has(k)) m.set(k, { vals, prob: 0 });
          m.get(k).prob += a.p * b.p * c.p;
        }
    return [...m.values()];
  }

  /* ---------- 全体の分析 ---------- */
  function analyze(input) {
    const cur = analyzeCurrent(input);
    return Object.assign(cur, analyzeChange(input));
  }

  // 今のグラステーブルだけを計算(速い)
  function analyzeCurrent(input) {
    const ctx = buildCtx(input);
    const current = (input.glasses || []).map((g) => num(g.v, 0));
    const cur = evaluateTable(ctx, current);
    return { ctx, results: cur.results, invalid: cur.invalid };
  }

  // チェンジの期待値とグラステーブル一覧(重い)
  function analyzeChange(input) {
    const ctx = buildCtx(input);
    const dist = valueDist(ctx);
    const tables = tableDist(dist);
    const cache = new Map();
    const bestFor = (vals) => {
      const k = vals.join(',');
      if (!cache.has(k)) {
        const ev = evaluateTable(ctx, vals);
        cache.set(k, ev.results[0] || null);
      }
      return cache.get(k);
    };

    const tableList = tables
      .map((t) => ({ vals: t.vals, prob: t.prob, best: bestFor(t.vals) }))
      .sort((a, b) => (b.best ? b.best.stats.u : -1e9) - (a.best ? a.best.stats.u : -1e9));

    let change = null;
    if (tables.length) {
      const stats = zero();
      let expCoins = 0;
      for (const t of tableList) {
        if (!t.best) continue;
        addTo(stats, t.best.stats, t.prob);
        expCoins += t.best.coins * t.prob;
      }
      const cost = ctx.changesUsed > 0 ? ctx.changeCost * ctx.coinMult : 0;
      change = {
        type: 'change',
        label: ctx.changesUsed > 0 ? `チェンジ (${cost}コイン) → 最善手` : 'チェンジ (無料) → 最善手',
        cards: [],
        keys: [],
        notes: ['新しい組み合わせごとに最善の行動を取った場合の平均'],
        coins: cost + expCoins,
        stats,
      };
    }

    return { change, tableList, dist };
  }

  PG.engine = { analyze, analyzeCurrent, analyzeChange, evaluateTable, buildCtx, enumeratePlans, preparePlan, solvePlan, valueDist, tableDist, poolDrinks, reqOf, levelAt, terminal };
})();
