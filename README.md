# PGST 期待値計算（非公式）

PUKEY GODDESS SHOT TRICK（英語名 Drunken Goddess Reflux）の勝負で使う、非公式の期待値計算機です。
グラスの度数・手札・酔い度・ファムのルールを入力すると、カードの使い方やチェンジごとに次の値を計算します。

- 自分とファムが得る酔い%の期待値
- 勝つ確率、負ける確率、オーバーキルの確率

ゲームの開発元・販売元とは関係ありません。

## 使い方
`index.html` をブラウザで開いてください。ビルドやインストールは必要ありません。
初めて開いたときは、ネタバレ防止のために確率の問題が1問出ます。正解すると使えるようになります。

## 計算の前提
- グラスを伏せてシャッフルした後、ファムは残りのグラスから等確率で1杯を選びます。
- カードのレベルは、使う瞬間の自分の酔い度から自動で決まります。強化済みの上限は設定画面で指定できます。
- チェンジ後の3杯は、解放済みのお酒からそれぞれ独立にランダムで選ばれると仮定しています。
- チェンジ費用やトリック税などのコインの額は、攻略情報に数値がないため、設定画面で入力します。

## データの出典
- [gamerch PGST攻略Wiki](https://gamerch.com/pgst/)
- [pukey-goddess-shot-trick.com](https://pukey-goddess-shot-trick.com/)
- [indiebase](https://indiebase.jp/pukey-goddess-shot-trick-guide/)
- [tposegaming](https://tposegaming.com/drunken-goddess-reflux-guide/)

## テスト
`tests.html` をブラウザで開くと、計算エンジンの自己テストが実行されます。
