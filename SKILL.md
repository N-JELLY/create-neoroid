---
name: create-neoroid
description: 画像、イラスト、スクリーンショット、既存のVRM・3Dアバターから純正NeoRoidのパーツを選び、配色や小物を調整してクレジット付きのVRM 1.0を作る。「NeoRoid化」「ネオロイドにして」などの依頼で使う。
---

# NeoRoidを作る

参照素材を受け取ったら、パーツ選び、造形、配色、VRM出力、表示確認まで一度の依頼で完了する。選択肢や途中の承認を求めない。既定ではローカルに新しいファイルを作る。元のアバターやスキル自体は編集しない。

## 造形の基本方針

- **元アバターのメッシュは一切流用しない。** 参照元の3Dモデルは外観の確認にだけ使う。髪・衣装・小物を含め、一部の切り出しや、縮小・変形・ポリゴン削減・リメッシュを施した形状の転用も禁止する。純正NeoRoidのパーツを土台にし、足りない形は新規に作る。
- **元の雰囲気を残し、NeoRoidの頭身に合わせてローポリにデフォルメする。** 小さく表示しても本人らしさが伝わる輪郭、目元、配色、特徴的なモチーフを優先する。髪は流れの近い束をまとめ、毛先の向きや顔まわりの余白を残す。細かな模様や縫い目は色面で表現する。
- 追加パーツは少ない面から作り、正面・斜め・側面・背面で輪郭や立体感が崩れる箇所だけ分割を増やす。丸みはスムースシェードを活かす。仕上げに全身を小さく表示して参照と見比べ、特徴が埋もれたら形や比率を調整する。

## 入力を読む

- 画像は実際に見て、顔の輪郭、目の開きと傾き、前髪の分け目、横髪と後ろ髪の長さ、服の輪郭と色、本人らしさを決めるモチーフを拾う。背景色や照明の色を素材色に混ぜない。見えない部分は左右、側面、同系色から補う。複数人なら明示された対象、次に主役を優先する。
- VRM・埋め込み型GLBは下記の参照コマンドを使い、四方向のPNGを見る。別形式なら、利用可能な3Dツールでローカルに正面・斜め・側面・背面をレンダリングする。参照元の作者名・連絡先・IDを出力の作者情報に流用しない。
- 文章だけでも具体的な指示から制作する。名前は指定、入力の作品名、ファイル名、NeoRoidの順に採用する。出力作者は本人の指定がなければ Anonymous とする。制作に必要な情報が一部欠けても、自然な推定で進めて最後に補った点を一言伝える。

## 純正パーツで組む

このファイルのあるフォルダを `$skill`、その中の scripts を `$s` とする。作業先は依頼の出力先か現在の作業フォルダ。コマンド例はPowerShell用。bashやzshでは `s="$skill/scripts"` として同じnodeコマンドを使う。Node.js 22以降とChromeまたはEdgeを使う。初回の依存関係はローカルの専用キャッシュに入る。素材別取得版では初回にPowerShellでサイトの静的素材を取得する。通常は同梱の assets を読み、サイト・Hub・データベースへの照会や更新確認を行わない。

```powershell
$s = Join-Path $skill 'scripts'
node "$s/create.cjs" --setup
# 3D参照のときだけ実行
node "$s/vrm.cjs" inspect "$inputModel"
node "$s/check.cjs" "$inputModel" reference.png ref
```

1. [パーツ早見表](assets/catalog.png)を画像として開く。別取得版ではセットアップが生成する。正面と横、後髪は背面と横を比較する。各枠は個別に拡大されるため、長さはモデルの座標も参照する。
2. [設計設定](references/design.md)を読み、入力に沿ったUTF-8の設計JSONを自分で作る。パーツと色を両方合わせる。純正の形で足りない特徴は、部位の変形、太い色面、最小限の追加メッシュで表現する。入力にない装飾は足さない。純正素体とその表情を維持する。
3. `node "$s/create.cjs" design.json Avatar.vrm` を実行する。名前の衝突時は版番号を付ける。生成された同名のPNGを開き、参照と見比べる。顔・髪型・衣装の識別性、横と後ろの破綻、半目、閉眼、左右のウインク、笑顔、母音、頭の回転を確認する。顔の模様はまぶたの変形範囲を避ける。問題があれば設定を修正して再出力し、比較まで自分で済ませる。
4. 完成VRMと確認PNG、再制作用JSONをリンクする。検証の範囲を正確に伝える。ローカルの結合試験はモーフを除いた形状の検査で、実サービスでの最適化結果は別。外部への公開やアップロードは依頼がある場合に限る。

### 顔まわりの照合

VRMを参照する場合は `node "$s/check.cjs" "$inputModel" source-head.png head`、出力後は `node "$s/check.cjs" Avatar.vrm result-head.png head` で頭部の四方向を比べる。画像入力なら同じ向きの参照画像と比べる。装飾の高さで画角が変わるので目の間隔を基準にする。

- 耳は髪から出る高さ、根元の幅、先端の丸み、左右の間隔、内毛の見える量を別々に合わせる。短くするときは根元を髪に沈める量も検討し、単純な縦縮小で輪郭が崩れるなら外周と内側のカーブを作り直す。横から見て厚みと傾きを確認する。
- 「横髪」は外側の輪郭と、目尻から頬に沿う毛束を区別する。尖りや隙間があれば `node "$s/check.cjs" Avatar.vrm hair-parts.png parts` で純正パーツを色分けし、原因を特定してから調整する。HairBaseやHairFrontの端も確認し、問題のない部位の形を維持する。斜めからも目を覆わず頬との間が透けないかを見る。
- 元の顔と出力の両目の間隔をそろえ、こめかみ・目尻・頬の各高さで毛束の見かけの幅、目との隙間、毛先の向きと位置を比べる。隙間を埋めるために手前の毛束全体を太らせない。まず奥の髪の位置と重なりを直し、必要な区間だけ厚みを変える。横顔では毛先が顔から浮いていないか、背面では裾が意図せず透けていないかも確認する。

### 追加パーツの仕上げ

丸みのある面は、隣り合う三角形で共有する辺の座標を一致させ、外側から見た頂点順をそろえる。法線の自動補間を活かし、面ごとに影色を塗り分けない。鋭い縁や板の表裏は分ける。髪の束、布の丸み、金属の折り目はそれぞれ [設計設定](references/design.md) の `smoothAngle` を選び、斜めから見て陰影の切れ目と輪郭を確認する。色の段差もなじませたい曲面だけ `smoothColors` を有効にする。

## Credits

### Skill and source assets

- NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu
- Model : amayadori, mohu_yan
- Skill Development : N-JELLY

The bundled assets come from [NeoRoid Creator 2](https://neoroid-creator.pages.dev/). See [NeoRoidHub for Unity](https://booth.pm/ja/items/2562276) for the original credits.

### Generated VRM files

Write the original system and model credits as separate entries in `extensions.VRMC_vrm.meta.references`. Keep skill development credits separate from avatar authorship. Omit web conversion tool credits. Add other credits only for materials used. Do not assume that the CC0 terms for Hub submissions cover bundled assets or user inputs.
