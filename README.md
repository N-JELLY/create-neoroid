# create-neoroid

> [!WARNING]
> **使用前に必ずお読みください**
>
> - **素材をAIに渡す前に**、画像やアバターの規約で、AIサービスへの入力・改変・二次創作が認められているか確認してください。購入したデータや非公開の素材を、公開IssueやPull Requestに添付しないでください。
> - **データの送信先に注意してください。** VRMの組み立てと描画はローカルで実行しますが、AIエージェントが入力ファイルや確認画像を外部サービスに送る場合があります。初回の依存パッケージ導入や不足素材の復旧には通信が発生します。
> - **完成VRMの既定設定は作者本人のみ使用可、個人・非営利、クレジット必須、再配布・改変不可です。** 作者名を省略すると `Anonymous` になります。公開・配布の前に、参照元の条件と出力VRMの設定を両方確認してください。参照したVRMの作者名やクレジットは自動で引き継ぎません。
> - **同梱素材について**　このスキルには許可を得てNeoRoidのメッシュとテクスチャを同梱しています。素材単体の再配布や別製品への組み込みを検討する場合は、その用途での利用条件を別途確認してください。

画像、イラスト、既存のVRM、または文章をもとに、純正NeoRoidのパーツを組み合わせて **VRM 1.0** のアバターを作る非公式のAIエージェント向けスキルです。髪型や配色の選択から、表情の確認、VRMの書き出しまでまとめて依頼できます。

**[素材同梱版をダウンロード](https://github.com/N-JELLY/create-neoroid/raw/refs/heads/main/dist/create-neoroid-bundled.zip)**　·　[パーツ早見表](assets/catalog.png)　·　[クレジット](#クレジット)

## 制作例　N-JELLY

![左は元のVRM、右はこのスキルで新しく制作したNeoRoid。丸い耳と白い内毛、黄色のゴーグル、緑のバンド、目元の模様を再現した比較画像](docs/n-jelly-comparison.png)

左のVRMを四方向から見て、右のアバターをこのスキルで新しく制作しました。純正の顔と髪をベースに、目尻から頬に沿う細い毛束や、外にはねるボブの毛先を作り込みました。耳、ゴーグル、しっぽもNeoRoidの頭身に合わせています。比較用のモデルデータは付属しません。

## お手本

![左は設定画、右は同梱の設計JSONから生成したNeoRoidを四方向から描いた画像。上から、稲妻のシャツの男の子、横結びの女の子、ねずみの耳としっぽの女の子](docs/examples.jpg)

[examples](examples) に、設定画と設計JSONを3体ぶん同梱しています。エージェントは近い1体を見て書き方をつかみ、手元で同じVRMを生成することもできます。キャラクターは作者のアバターライブラリのものです。

| お手本 | 見どころ |
| --- | --- |
| [kazuki](examples/kazuki/design.json) | 純正の髪、胴に塗ったベストとシャツ、歯を見せた笑顔、くるっと曲がるアホ毛 |
| [natsume](examples/natsume/design.json) | 揺れる横結び、シュシュ、短い袖口 |
| [chiko](examples/chiko/design.json) | 丸い耳、2本の前歯、背中の中央から生えて揺れるしっぽ |

## できること

- まず純正の髪型・服・表情の組み合わせで表せるかを試し、足りなければ毛束、耳、しっぽ、小物を足します。それでも表せない部分だけを新しく作ります。
- 髪、しっぽ、垂れ耳を揺らせます（VRMC_springBone）。
- 左右で違う髪色、毛先の染め分け、1束だけのメッシュを、毛束の切れ目や先で終わる自然な境目で塗り分けます。猫耳の内側と毛、袖口の色も変えられます。
- 笑った口、歯、八重歯、舌を純正の口に付けます。話すと一緒に動きます。
- 服の柄は純正の胴に直接塗るので、体が太く見えません。
- 書き出すたびに、7,500ポリゴン以内への調整、テクスチャの詰め直し、口の浮きの補正、前髪の厚み付けを自動で行います。
- 手には何も持たせません。そのキャラクターに欠かせない物や、依頼で指定した物だけを作ります。
- 首や指、手に持った物、体を包む服、中央から外れたしっぽ、隠れた目、頭の隙間などを自動で検査します。

## 動作環境

- Node.js 22以降とnpm、Google ChromeまたはMicrosoft Edge
- [SKILL.md](SKILL.md) を読み、画像の確認、ローカルファイルの読み書き、Node.jsコマンドの実行ができるAIエージェント

Windows上のCodexでVRMの生成とプレビューを確認しています。ほかのエージェントについては、公式ドキュメントに基づく導入例を掲載しています。実行環境によっては、ファイル操作やコマンド実行の許可が必要です。

## 使い方

### 1. エージェントに登録する

素材同梱版のZIPを展開し、**`create-neoroid` フォルダを丸ごと**、使うエージェントの保存先に置きます。下表のパスは作業プロジェクトのルートからの相対パスです。各フォルダの直下に `SKILL.md`、`scripts/`、`assets/` があることを確認して、新しいセッションを開いてください。

| エージェント（公式ガイド） | プロジェクト内の配置先 | 呼び出し方 |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/skills) | `.claude/skills/create-neoroid/` | `/create-neoroid` に続けて依頼を入力 |
| [Gemini CLI](https://geminicli.com/docs/cli/skills/) | `.gemini/skills/create-neoroid/` | `/skills list` で確認し、「create-neoroid を使って」と依頼 |
| [GitHub Copilot（VS Code）](https://code.visualstudio.com/docs/agents/reference/agent-skills-reference) | `.github/skills/create-neoroid/` | Copilotの[チャットで `/` を入力](https://code.visualstudio.com/docs/agent-customization/agent-skills#_use-skills-as-slash-commands)し、`create-neoroid` を選択 |
| [Codex CLI・IDE拡張](https://developers.openai.com/codex/skills) | `.agents/skills/create-neoroid/` | `$create-neoroid` に続けて依頼を入力 |

複数のプロジェクトで共用する場合は、Claude Codeでは `~/.claude/skills/`、Gemini CLIでは `~/.gemini/skills/`、Codexでは `~/.agents/skills/` の下に置けます。`~` はホームフォルダです。すでにスキルが認識されている場合、重複して配置する必要はありません。

**スキル登録機能がない場合**は、展開したフォルダを作業場所に置き、次のように依頼してください。エージェントがローカルコマンドを実行できない場合でも、設計JSONがあれば下の手順で手元のPCから生成できます。

> `create-neoroid/SKILL.md` を読み、その手順に沿って添付画像からNeoRoidを作って。VRM、確認用PNG、再編集用の設計JSONを保存して。

### 2. 素材を添付して依頼する

上表の方法でスキルを呼び出し、画像やVRMを添付するか、エージェントが読み取れるローカルファイルのパスを指定します。初回は必要なnpmパッケージを自動でインストールします。

> 添付画像をもとにNeoRoidを作って。モデル名は「ミント」、作者名は「Sample Creator」。前髪の分け目と左右で違う瞳の色を残して。

> このVRMを参考に、髪型と服のシルエットを合わせて。背面や小物の細部はおまかせ。

文章だけでも作れます。見えない部分や指定のない部分はエージェントが補います。先に髪型や服を選びたい場合は、[パーツ早見表](assets/catalog.png) の名前を指定してください。

### 3. 仕上がりを確認する

| ファイル | 用途 |
| --- | --- |
| `Avatar.vrm` | 完成したアバター。純正の骨格と表情を含みます。 |
| `Avatar.png` | 正面・斜め・側面・背面と、まばたき・笑顔・母音などの確認画像です。 |
| `design.json` | エージェントが作成したパーツ、色、小物などの設定です。再制作に使えます。 |

ファイル名は一例です。修正するときは設計JSONを添付し、「髪色だけ少し明るくして、別名で保存して」のように依頼できます。

純正NeoRoidの体型を保つため、手は胴から離れたままにし、腕や脚、足先、靴、首、指は追加しません。元の服の特徴は、胴体や浮いた手の配色・模様に取り入れます。

以前の版で作った設計JSONもそのまま使えます。再生成すると新しい仕上げが反映され、ファイルが小さくなります。口の位置、淡い髪の陰影、前髪の厚みは以前と少し変わることがあります。

### 4. 最適化後の見た目を確認する

スキルは [Avatar Optimizer](https://github.com/WebXR-JP/avatar-optimizer) 0.9.1 を使い、512pxのアトラス化、メッシュ簡略化、KTX2圧縮を行った状態の確認画像も作成します。初回の検査時に追加のnpmパッケージを取得し、以降はローカルのキャッシュを使います。検査でVRMを外部に送信したり、上書きしたりすることはありません。

手元で確認する場合は、スキルのフォルダで次のコマンドを実行します。

```sh
node ./scripts/check.cjs ./Avatar.vrm ./optimized.png optimizer 512
```

通常の画像と比べ、表情や小物の色、最後の2段の口元を確認してください。利用先のバージョンや設定によって結果は変わります。

`optimizer 512` の代わりに `hair` を付けると頭を8方向から、`swing` を付けると髪やしっぽが揺れる様子を描きます。

<details>
<summary>設計JSONから手元で再生成する</summary>

スキルのルートでターミナルを開き、保存した `design.json` を指定します。出力先には、同名のVRMとPNGが存在しない名前を選んでください。

```sh
node ./scripts/create.cjs ./design.json ./Avatar-v2.vrm
node ./scripts/vrm.cjs inspect ./Avatar-v2.vrm
```

1行目でVRMと確認用PNGを生成して検査の結果を表示し、2行目で作者名、参照元、利用条件などを表示します。パーツや色の指定方法は[設計JSONのリファレンス](references/design.md)を参照してください。

</details>

## クレジット

### スキルと同梱素材

```text
NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu
Model : amayadori, mohu_yan
Skill Development : N-JELLY
```

同梱のメッシュとテクスチャは [NeoRoid Creator 2](https://neoroid-creator.pages.dev/) の素材です。元のシステムとモデルのクレジットは [NeoRoidHub for Unity](https://booth.pm/ja/items/2562276) で確認できます。

### 生成したVRMに記録される情報

このスキルは、上記3行のクレジットを完成VRMの `extensions.VRMC_vrm.meta.references` に1行ずつ自動で書き込みます。アバターの作者名は別途 `meta.authors` に記録され、指定がなければ `Anonymous` になります。参照素材の利用条件で追加のクレジット表記が必要な場合は、制作を依頼するときにその内容も指定してください。

## 不具合を報告するとき

OS、エージェント名、Node.jsのバージョン、再現手順とエラー文をお知らせください。ログ内のユーザー名やローカルパスは伏せ、サンプルには公開できる素材を使用してください。
