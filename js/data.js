/*
 * PUKEY GODDESS SHOT TRICK ゲームデータ
 * 出典: gamerch.com/pgst (1040071 カクテル一覧, 1040074 酩酊トリック一覧, 1040075 ルール一覧),
 *       pukey-goddess-shot-trick.com, indiebase.jp, tposegaming.com (ルールの登場LEVEL・変更コスト)
 * 数値はゲーム発売直後(2026/12)の攻略情報。食い違いがある箇所はコメントに記載。
 */
(function () {
  'use strict';
  const PG = (window.PG = window.PG || {});

  // 酒: abv は基本度数。astaquila は可変(ファムの酔い度の半分)。
  // card: 飲むと得るカード ('basic' = チェック/トゥーハンド/クールダウンのどれか)
  // kind: 'base' 最初から / 'special' 魂を飲み込むと解放 / 'rule' ファムルールで出現
  const drinks = [
    { id: 'hellmouth', name: 'ヘルモット', abv: 1, card: 'basic', kind: 'base' },
    { id: 'hellquila', name: 'ヘルテキーラ', abv: 5, card: 'basic', kind: 'base' },
    { id: 'lucifabsinthe', name: 'ルシファブサン', abv: 1, card: 'heavenhell', kind: 'special', soul: '傲慢の魂Ⅰ' },
    { id: 'belphemead', name: 'ベルフェミード', abv: 1, card: 'bell', kind: 'special', soul: '怠惰の魂Ⅰ' },
    { id: 'asmoretto', name: 'アスモレット', abv: 1, card: 'kiss', kind: 'special', soul: '色欲の魂Ⅰ' },
    { id: 'satavodka', name: 'サタウォッカ', abv: 5, card: 'breakthrough', kind: 'special', soul: '憤怒の魂Ⅰ' },
    { id: 'mammotreau', name: 'マモントロー', abv: 5, card: 'blessing', kind: 'special', soul: '強欲の魂Ⅰ' },
    { id: 'leviavit', name: 'レヴィアヴィット', abv: 5, card: 'reset', kind: 'special', soul: '嫉妬の魂Ⅰ' },
    { id: 'beelzebourbon', name: 'ベルゼバボン', abv: 5, card: 'doping', kind: 'special', soul: '暴食の魂Ⅰ' },
    { id: 'hellspirytus', name: 'ヘルスピリタス', abv: 9, card: 'basic', kind: 'rule' },
    { id: 'water', name: 'お水', abv: -3, card: null, kind: 'rule' },
    { id: 'astaquila', name: 'アスタキーラ', abv: null, card: null, kind: 'rule' },
  ];

  // 酩酊トリック。req: 必要酔い度 (Lv1, Lv2, Lv3, MAX)。relMax: 「酔い度上限 - n」型の必要酔い度。
  // ending: 使うと即座にグラス選択へ進む(ターンの最後にしか使えない)
  // passive: 手札にあるだけで効く生成カード
  const cards = {
    check: {
      name: 'チェック', short: 'チェ', req: [1, 13, 25, 37],
      extra: [0, 0.3, 0.6, 0.9],
      desc: ['グラスを1つ確認', '+30%でもう1つ確認', '+60%でもう1つ確認', '+90%でもう1つ確認'],
    },
    twohand: {
      name: 'トゥーハンド', short: '2H', req: [2, 14, 26, 38], ending: true,
      half: [0, 0.1, 0.25, 0.5],
      desc: ['自分が2杯飲み残り1杯をファムへ', '+10%で自分の上昇半減', '+25%で上昇半減', '+50%で上昇半減'],
    },
    cooldown: {
      name: 'クールダウン', short: 'CD', req: [2, 14, 26, 38],
      reduce: [8, 8, 8, 10], maxDown: [3, 2, 1, 1],
      desc: ['酔い度-8 / 上限-3', '酔い度-8 / 上限-2', '酔い度-8 / 上限-1', '酔い度-10 / 上限-1'],
    },
    blessing: {
      name: '悪魔の祝福', short: '祝福', req: [10, 22, 34, 46],
      mult: [2, 3, 4, 5],
      desc: ['グラス1つの度数×2', '度数×3', '度数×4', '度数×5'],
    },
    bell: {
      name: '錯乱の鐘', short: '鐘', req: [10, 22, 34, 46], ending: true,
      success: [0.5, 0.7, 0.9, 1.0],
      desc: ['ファムに2杯飲ませる(成功50%)', '成功70%', '成功90%', '成功100%'],
    },
    breakthrough: {
      name: 'ブレイクスルー', short: 'BT', req: [2, 14, 26, 38], ending: true,
      desc: ['グラスを1つ割り自分は飲まない', '+次ドローで50%チェック', '+次ドローでチェック1枚', '+次ドローでチェック2枚'],
    },
    doping: {
      name: 'ドーピング', short: 'ドープ', req: [1, 13, 25, 37],
      desc: ['飲んだ杯数だけ悪魔の肝臓Lv1をドロー', '肝臓Lv2', '肝臓Lv3', '肝臓MAX'],
    },
    heavenhell: {
      name: '天国地獄', short: '天獄', req: [2, 14, 26, 38],
      // Lv2以上はコインが遅く、お水かヘルスピリタスを狙って選べる(ユーザー確認済み)
      desc: ['グラス1つを50%でお水/ヘルスピリタスに', 'お水/ヘルスピリタスを自分で選べる', 'お水/ヘルスピリタスを自分で選べる', 'お水/ヘルスピリタスを自分で選べる'],
    },
    kiss: {
      name: 'ピューキーキス', short: 'キス', relMax: [4, 3, 2, 1], ending: true,
      desc: ['このターンの自分の上昇をファムへ (次ドロー0枚)', '次ドローはチェック1枚のみ', 'チェック2枚のみ', 'チェック3枚のみ(Lv4は未確認)'],
    },
    reset: {
      name: 'リセットショット', short: 'リセ', req: [2, 14, 26, 38],
      desc: ['手札をランダムに入れ替え', '+25%でチェック', '+50%でチェック', '+チェック確定'],
    },
    liver: {
      name: '悪魔の肝臓', short: '肝臓', passive: true,
      values: [1, 2, 3, 4],
      desc: ['2ターン 1杯ごとの上昇-1', '上昇-2', '上昇-3', '上昇-4'],
    },
    badbuzz: {
      name: '悪酔い', short: '悪酔', passive: true,
      values: [1, 2, 3, 4], // gamerch では +1 のみ記載。英語圏攻略では +1〜+4。設定で切替
      desc: ['2ターン 1杯ごとの上昇+1', '上昇+2', '上昇+3', '上昇+4'],
    },
  };

  const cardOrder = ['check', 'twohand', 'cooldown', 'blessing', 'bell', 'breakthrough', 'doping', 'heavenhell', 'kiss', 'reset', 'liver', 'badbuzz'];

  // ファムのルール。cost: 変更コスト / levels: 登場LEVEL (英語圏攻略の表より)
  const rules = [
    { id: 'double', name: 'ダブル', cost: 100, levels: '1-2', desc: 'お酒の度数・得る/払うコイン・ファムトリックまでの進行が2倍' },
    { id: 'triple', name: 'トリプル', cost: 100, levels: '3-5', desc: 'お酒の度数・得る/払うコインが3倍。次ターンにファムトリック発動' },
    { id: 'chaser', name: 'チェイサー', cost: 50, levels: '1-2', desc: 'ボトル候補にお水(-3)が混ざる' },
    { id: 'hellspirytus', name: 'ヘルスピリタス', cost: 100, levels: '1', desc: 'ボトル候補にヘルスピリタス(9)が混ざる' },
    { id: 'astaquila', name: 'アスタキーラ', cost: 200, levels: '3-5', desc: 'ファムの酔い度が半減し、その値と同じ度数のアスタキーラが混ざる' },
    { id: 'chaos', name: 'カオストリック', cost: 100, levels: '全', desc: '手札の酩酊トリックがランダムに変わる(手札を入力し直してください)' },
    { id: 'suddendeath', name: 'サドンデス', cost: 100, levels: '2-5', desc: 'ボトル候補が度数5以上のお酒だけになる' },
    { id: 'brainfog', name: 'ブレインフォグ', cost: 200, levels: '2-5', desc: '酩酊トリックの必要酔い度+20' },
    { id: 'armageddon', name: 'ハルマゲドン', cost: 200, levels: '3-5', desc: 'ボトル候補がお水(-3)とヘルスピリタス(9)だけになる' },
    { id: 'limit', name: '制限', cost: 200, levels: '3-5', desc: 'このターン使える酩酊トリックがランダムな1種類だけ' },
    { id: 'decree', name: '悪魔のお触れ', cost: 200, levels: '3-5', desc: 'ファムの酔い度が飲んだグラスの度数分だけ減る' },
    { id: 'lastcall', name: '終杯宣告', cost: 300, levels: '3-5', desc: 'オーバーキル(上限+10)でしか倒せない。届かなければ上限-6に戻る' },
    { id: 'hangover', name: 'ハングオーバー', cost: 200, levels: '4-5', desc: '手札のランダムな1枚が悪酔いに変わる(手札を入力し直してください)' },
    { id: 'femmeblessing', name: 'ファムの祝福', cost: 300, levels: '4-5', desc: 'ファムより強いお酒を飲まないと自分の酔い度上限-10' },
    { id: 'tricktax', name: 'トリック税', cost: 200, levels: '2-5', desc: '酩酊トリックの使用にコインが必要' },
  ];

  const levelLabel = (lv) => (lv >= 4 ? 'MAX' : 'Lv' + lv);

  PG.data = {
    drinks,
    drinkById: Object.fromEntries(drinks.map((d) => [d.id, d])),
    cards,
    cardOrder,
    rules,
    ruleById: Object.fromEntries(rules.map((r) => [r.id, r])),
    levelLabel,
    WATER: -3,
    HELLSPIRYTUS: 9,
  };
})();
