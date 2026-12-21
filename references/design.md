# 設計JSON

すべて省略可能。以下は書式例。毎回入力の特徴から作成する。

```json
{
  "name": "NeoRoid",
  "version": "1.0",
  "parts": {"HairFront":"HairFront.7","HairBack":"HairBack.3","Body":"Body1"},
  "colors": {"skin":"#ffe2ca","hair":"#343749","iris":"#559977","outfit":"#417789","lower":"#283f51","ink":"#302036"},
  "regions": {"Arm1":"#537283"}
}
```

## パーツ

`parts` のキーと候補は次のとおり。英字、ピリオドの有無に注意。不要な任意パーツは空文字にする。指定を省略したときの値は scripts/build.cjs の defaults を参照する。

| グループ | 候補 |
|---|---|
| Face | Face.1 〜 Face.4 |
| Eye / EyeBrow | Eye / EyeBrow1、EyeBrow2 |
| Mouth / Cheek | Mouth.1、Mouth.2 / Cheek |
| HairBase | HairBase.001 |
| HairFront | HairFront.1 〜 HairFront.8 |
| HairBack | HairBack.1 〜 HairBack.12 |
| HairSide | HairSide.1 〜 HairSide.6 |
| Ponytail | Ponytail、空文字 |
| Ear | Ear.1 猫、Ear.2 狐、Ear.3 兎、空文字 |
| Arm / Body | Arm.1 〜 Arm.3 / Body1 〜 Body4 |

顔、目、口、髪の土台、胴体、浮いた手は必須。後髪は頭頂部も覆う。顔型は目の開きと目尻で選ぶ。髪の長さは assets/model.json の各メッシュの positions を3値ごとに読み、Yの最小値を比べる。身長や頭身は純正の比率を保つ。左右を入れ替えないよう正面から確認する。

## 体型と口の制約

- `Arm` は純正の浮いた手と袖口。腕・脚・足・靴を追加しない。`Arm` と `Body` は純正パーツの選択と配色だけで調整し、拡縮や移動で隙間を埋めない。
- 追加パーツの `bone` は `head`、`neck`、`hips`、`spine`、`chest`、`upperChest` と、手元の小物用の `leftHand`、`rightHand` に限る。手の小物は選んだ側の純正パーツの範囲から各軸25mm以内に収める。胴の横の隙間と裾の下を空け、しっぽは裾の後ろに置く。
- 口の色は `regions.Mouth` で指定する。白に近い明るい色は既定の赤茶に戻す。両方の口で共通の保護範囲（1024角の左上原点で x=144〜351、y=656〜719）には `paint` が反映されない。書き出し時に左右を連続した幅176px、高さ40pxのUVに展開する。

## 縮小と圧縮に備える

- [Avatar Optimizer](https://github.com/WebXR-JP/avatar-optimizer) はアトラスにメッシュのUVが覆う部分を描き、周囲の色を補う。細い島は縮小時に画素の中心から外れ、元画像に塗った余白だけでは色が残らない。UVを点や細線に潰さない。
- 追加パーツがあると元画像は2048×1024になる。512角のアトラスを想定すると、元の幅16pxの模様が幅4px程度まで縮む場合がある。重要な線や隙間はこれを目安に太さを確保する。顔の印象が変わる場合は、細い縁取りを省いて大きな色面の明度差で区別する。
- 髪、服、小物の輪郭は少ない面で明確にする。極細の浮いた板や重なる面を避け、細かな反射や縫い目はまとめる。追加パーツの配色は繰り返し使う。補間する配色が増えると1色あたりの領域が狭くなるため、`smoothColors` は必要な曲面に絞る。
- `check.cjs` の `optimizer` は0.9.0の `optimizeModel` でアトラス化、未使用表情の整理、対象メッシュの簡略化（目標比率0.5）、KTX2圧縮を実行する。`atlas` は同じ条件でKTX2だけを省く。解像度は256、512、1024、2048から選択できる。検査用PNGには実際に最適化したモデルを描画する。

## 色と形

- colors は共通色。regions は部位別の上書き。すべて #RRGGBB。髪は HairFront、HairSide、HairBack、HairBase、Ponytail、Ear。顔は Face、Eyebrow、Eyeline、Eyewhite、Highlight、Cheek、Mouth。左目は Eye1 と Eye2、右目は Eye3 と Eye4。袖と手は Arm1 と Arm2、上衣・首元・下衣は Body1、Body2、Body3。一部の服は下衣の領域をほぼ使わない。
- `"transform":{"HairSide":{"scale":[1,1.06,1],"offset":[0,-4,0]}}` のようにグループ全体の中心から拡縮後、mm単位で平行移動する。左右一体パーツはX倍率で間隔も変わる。目と口は顔のモーフと整合する位置を守る。
- `paint` は配列。各要素は `{"color":"#fff0bc","points":[[x1,y1],[x2,y2],[x3,y3]]}` の形式で、座標は数値に置換する。1024角の元UVに不透明な多角形を重ねる。左上原点で x=1024u、y=1024(1−v)。assets 内の各マスクPNGを見て領域を特定する。広い色面を優先し、細い文字や圧縮で消える模様は省く。動くまぶた、口の境界をまたがない。
- `attachments` は必要な場合だけ使う。各要素は `{"name":"Pin","bone":"head","triangles":[["#f5d34c",[70,1040,171],[112,1045,163],[101,1084,168]]]}` の形式。各三角形は色と3頂点。右手系、上が+Y、正面が+Z、本人の左が+X。位置はバインド姿勢のモデル空間でmm。純正 positions はmのため1000倍して位置合わせする。外向きの頂点順にし、横からも見える厚みを付ける。色は全小物で64色以内。指定した人型ボーンに追従し、共通アトラスの右半分を使う。
- authors は作者名の配列、references は追加の参照元の配列。既定は作者限定、個人非営利、クレジット必須、再配布・改変不可。権利条件は入力や指示に応じて設定を確認し、独断で緩めない。

## 追加パーツの陰影

`attachments` の各要素で指定する。純正パーツの法線は変えない。

- `smoothAngle` は隣り合う面の法線がなす角度の上限（度）。省略すると60。0でフラット、丸い布や樹脂は45〜60、少ない面で作った丸い髪束は75〜90が目安。鋭い折り目を残すときは上限を下げる。必要なら曲面と硬い縁を別パーツに分ける。
- 座標が一致する共有辺を逆方向にたどる2面だけをつなぐ。頂点だけの接触、3面以上が集まる辺、別パーツの間では補間しない。UVや色が分かれていても法線はつながる。左右反転して作った面は頂点順も反転する。
- `smoothColors` は既定で `false`。連続したグラデーションにしたい部分だけ `true` にすると、滑らかな面の色を頂点で平均し、共通アトラスに焼き込む。模様や縁取りは既定のままにする。入力色は合計64色まで、補間後の三角形の配色は合計1024通りまで。

## ローカル実行

- 依存は scripts/package.json に記載。通常は OS のローカルキャッシュ create-neoroid/v1 を使う。NEOROID_DEPS で場所を、CHROME_PATH でChromium系実行ファイルを指定できる。別取得版は初回に Windows PowerShell または pwsh が必要。
- 配布素材の出典は https://neoroid-creator.pages.dev/assets/model.json と同ディレクトリ内の23枚のPNG。scripts/assets.json が固定したSHA-256一覧。素材の欠損や破損時だけ scripts/restore.ps1 で該当ファイルを再取得する。公開側のバージョンが変わり不一致の場合は、検証を無効化せず、同梱版か検証済みの同じバージョンを使う。
- モデル作成と描画を分ける場合は `node "$s/build.cjs" design.json Avatar.vrm`、`node "$s/check.cjs" Avatar.vrm check.png`。出力は新規ファイル限定。ビューワーは外部HTTP通信を遮断する。MToonとunlitの併記で glTF Validator が MULTIPLE_EXTENSIONS を出すことがある。VRM固有の動作確認には three-vrm の描画結果を使う。
