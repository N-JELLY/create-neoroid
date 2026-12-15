# create-neoroid

画像、イラスト、既存のVRM、または文章をもとに、純正NeoRoidのパーツを組み合わせて **VRM 1.0** のアバターを作るAIエージェント向けスキルです。髪型や配色の選択から、表情の確認、VRMの書き出しまでまとめて依頼できます。

## 使い方

### 1. インストールする

1. Node.js 22以降とnpm、Google ChromeまたはMicrosoft Edgeを用意します。
2. [素材同梱版のZIP](https://github.com/N-JELLY/create-neoroid/raw/refs/heads/main/dist/create-neoroid-bundled.zip) を展開します。ダウンロードにはリポジトリへのアクセス権が必要です。
3. 展開した `create-neoroid` フォルダを、使用するエージェントのスキル保存先に置きます。WindowsのCodexでは、標準設定で `%USERPROFILE%\.codex\skills\create-neoroid\SKILL.md` が見える配置にします。
4. 新しいセッションを開き、`$create-neoroid` を呼び出します。

画像を見て特徴を読み取り、ローカルファイルを操作し、Node.jsコマンドを実行できるエージェントが必要です。ほかのエージェントでは、スキルの登録方法や呼び出し方が異なる場合があります。

### 2. 素材を添付して依頼する

画像やVRMを添付して、次のように依頼します。モデル名や作者名も一緒に指定できます。

> $create-neoroid 添付画像をもとにNeoRoidを作って。モデル名は「ソラ」、作者名は「Aoi」。前髪の分け目と左右で違う瞳の色を残して。

> $create-neoroid このVRMを参考に、髪型と服のシルエットを合わせて。背面や小物の細部はおまかせ。

文章だけでも作れます。見えない部分や指定のない部分はエージェントが補います。先に髪型や服を選びたい場合は、[パーツ早見表](assets/catalog.png) の名前を指定してください。

### 3. 仕上がりを確認する

| ファイル | 用途 |
| --- | --- |
| `Avatar.vrm` | 完成したアバター。純正の骨格と表情を含みます。 |
| `Avatar.png` | 正面・斜め・側面・背面と、まばたき・笑顔・母音などの確認画像です。 |
| `design.json` | エージェントが作成したパーツ、色、小物などの設定です。再制作に使えます。 |

ファイル名は一例です。修正するときは設計JSONを添付し、「髪色だけ少し明るくして、別名で保存して」のように依頼できます。

<details>
<summary>設計JSONから手元で再生成する</summary>

スキルのルートでPowerShellを開き、保存した `design.json` を指定します。出力先には、同名のVRMとPNGが存在しない名前を選んでください。

```powershell
node ./scripts/create.cjs ./design.json ./Avatar-v2.vrm
node ./scripts/vrm.cjs inspect ./Avatar-v2.vrm
```

1行目でVRMと確認用PNGを生成し、2行目で作者名、参照元、利用条件などを表示します。パーツや色の指定方法は[設計JSONのリファレンス](references/design.md)を参照してください。

</details>

## クレジット

生成したVRMの参照元欄（`extensions.VRMC_vrm.meta.references`）には、次の2項目を自動で記録します。作品紹介などにクレジットを掲載する際にも使えます。

```text
NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu
Model : amayadori, mohu_yan
```

同梱のメッシュとテクスチャは [NeoRoid Creator 2](https://neoroid-creator.pages.dev/) の素材を使用しています。原システムとモデルの制作者は [NeoRoidHub for Unity のクレジット](https://booth.pm/ja/items/2562276) でも確認できます。

## 注意事項

- **入力素材**　利用できる画像やアバターを使用し、参照元の利用条件を確認してください。参照したVRMの作者名やクレジットは自動で引き継ぎません。追加表記が必要な場合は依頼時に指定してください。
- **作者名と利用設定**　作者名を省略すると `Anonymous` になります。出力VRMの既定値は、使用者が作者本人のみ、個人の非営利利用、クレジット必須、再配布・改変不可です。公開や配布の前に、作品の利用条件とVRMの設定を確認してください。
- **通信**　同梱版は通常、ローカルの素材を使用します。初回のnpmパッケージ導入時や不足素材の復旧時には通信が発生します。添付データの取り扱いは、使用するAIエージェントの設定も確認してください。
- **表示と互換性**　参照素材の特徴をNeoRoidの体型やパーツに合わせて再構成するため、細部の形や色は変わることがあります。ローカルの表示・結合テスト後も、利用先のテクスチャ圧縮や最適化で見え方が変わることがあります。アップロード後は表情や小物も確認してください。
