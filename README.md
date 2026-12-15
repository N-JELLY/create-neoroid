# create-neoroid

> [!WARNING]
> **使用前に必ずお読みください**
>
> - **素材をAIに渡す前に**、画像やアバターの規約で、AIサービスへの入力・改変・二次創作が認められているか確認してください。購入したデータや非公開の素材を、公開IssueやPull Requestに添付しないでください。
> - **データの送信先に注意してください。** VRMの組み立てと描画はローカルで実行しますが、AIエージェントが入力ファイルや確認画像を外部サービスに送る場合があります。初回の依存パッケージ導入や不足素材の復旧には通信が発生します。
> - **完成VRMの既定設定は作者本人のみ使用可、個人・非営利、クレジット必須、再配布・改変不可です。** 作者名を省略すると `Anonymous` になります。公開・配布の前に、参照元の条件と出力VRMの設定を両方確認してください。参照したVRMの作者名やクレジットは自動で引き継ぎません。
> - **同梱素材について**　このスキルには許可を得てNeoRoidのメッシュとテクスチャを同梱しています。素材単体の再配布や別製品への組み込みを検討する場合は、その用途での利用条件を別途確認してください。

画像、イラスト、既存のVRM、または文章をもとに、純正NeoRoidのパーツを組み合わせて **VRM 1.0** のアバターを作る非公式のAIエージェント向けスキルです。髪型や配色の選択から、表情の確認、VRMの書き出しまでまとめて依頼できます。

**[素材同梱版をダウンロード](https://github.com/N-JELLY/create-neoroid/raw/refs/heads/main/dist/create-neoroid-bundled.zip)**　·　[パーツ早見表](assets/catalog.png)　·　[Credits](#credits)

## 制作例　N-JELLY

![左は元のVRM、右はこのスキルで新しく制作したNeoRoid。丸い耳と白い内毛、黄色のゴーグル、緑のバンド、目元の模様を再現した比較画像](docs/n-jelly-comparison.png)

左のVRMを四方向から見て、右のアバターをこのスキルで新しく制作しました。純正の顔と髪をベースに、目尻から頬に沿う細い毛束や、外にはねるボブの毛先を作り込みました。耳、ゴーグル、しっぽもNeoRoidの頭身に合わせています。比較用のモデルデータは付属しません。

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

NeoRoidの体型やパーツに合わせて再構成するため、細部の形や色は元の素材と異なる場合があります。利用先でテクスチャ圧縮や最適化が行われる場合は、アップロード後にも表情や小物の表示を確認してください。

<details>
<summary>設計JSONから手元で再生成する</summary>

スキルのルートでターミナルを開き、保存した `design.json` を指定します。出力先には、同名のVRMとPNGが存在しない名前を選んでください。

```sh
node ./scripts/create.cjs ./design.json ./Avatar-v2.vrm
node ./scripts/vrm.cjs inspect ./Avatar-v2.vrm
```

1行目でVRMと確認用PNGを生成し、2行目で作者名、参照元、利用条件などを表示します。パーツや色の指定方法は[設計JSONのリファレンス](references/design.md)を参照してください。

</details>

## Credits

### Skill and source assets

```text
NeoRoid Creator 2 Original System : Aetoriz, orange, rhenium, tuttu
Model : amayadori, mohu_yan
Skill Development : N-JELLY
```

The bundled meshes and textures come from [NeoRoid Creator 2](https://neoroid-creator.pages.dev/). See [NeoRoidHub for Unity](https://booth.pm/ja/items/2562276) for the original system and model credits.

### N-JELLY example

- Original VRM (NJelly_VRM10) by Rime
- NeoRoid adaptation by N-JELLY, created with this skill

### Generated VRM files

The skill writes the original system and model credits to `extensions.VRMC_vrm.meta.references`. The avatar author is set separately in `meta.authors` and defaults to `Anonymous`. Include any additional credits required by your reference materials.

## 不具合を報告するとき

OS、エージェント名、Node.jsのバージョン、再現手順とエラー文をお知らせください。ログ内のユーザー名やローカルパスは伏せ、サンプルには公開できる素材を使用してください。
