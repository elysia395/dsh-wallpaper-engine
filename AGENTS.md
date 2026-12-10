# Agent instructions / 给 AI 助手的说明

> 本文件只放 AI 助手开工前必守的硬边界；完整贡献细则见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)，文档体系与目录约定见 [`docs/README.md`](./docs/README.md)。
>
> Hard boundaries for AI assistants; full contributor rules live in [`CONTRIBUTING.md`](./CONTRIBUTING.md) and doc conventions in [`docs/README.md`](./docs/README.md).

## 1. PR 标题讲人话，正文专业 / Plain-language PR title, professional body

标题是评审第一眼信息：**说清改哪里、做了什么、解决什么问题**；实现细节、术语与验证说明放正文（详规与正反例见 `CONTRIBUTING.md`「PR titles」及 [#323](https://github.com/elysia395/dsh-wallpaper-engine/issues/323)）。

- 推荐结构：`类型：范围/功能，做了什么，解决什么问题`（如 `修复 / 新增 / 优化 / 重构`）。
- 禁止只写空泛结果（如 `优化性能`、`提升体验`、`增强稳定性`、`重构抽象层`、`enhance maintainability`），也不要原样照搬 commit message 或计划标题。
- 外部贡献者需先在 issue 获 `status:accepted` → `/assign` → `/approve`，并在 PR 正文独立行写明 `Fixes #N` / `Refs #N`（见 `CONTRIBUTING.md`「Approval before opening a PR」）。

Make the PR title readable to someone unfamiliar with the code: **what changed, where, and what problem it solves** (`type: scope/feature — change & problem`). Put implementation details and test notes in the body. Never pass bare vague phrases or raw commit/plan headings as the title. External contributors must complete the issue claim gate first and include standalone `Fixes #N` / `Refs #N` lines in the PR body.

## 2. 唯一源码与构建产物 / Canonical source & build artifacts

- 浏览器端源码分两处：主包 `src/client.js` + `src/**`（`INLINE_MODULES` 见 `scripts/build-client.mjs`），以及声明了浏览器半边的 standalone 子包各自的 `packages/<pkg>/src/**`（配方见 `packages/<pkg>/client.build.json`）。
- 产物**严禁手改或提交入库**：主包 `lib/client.js`、子包产物（配方里的 `artifact`）、`docs/images` 都不入库；改动上述任一处源码后，在运行 `verify` 或打包前必须先执行 `npm run build`（`test/verify-client-sync.mjs` 会逐份产物校验逐字节同步）。
- `src/styles.js` 注释禁止出现反引号或字面样式声明；宿主端改动位于 `lib/*.js`，改后需重启目标 DSH 宿主；本地源码套件安装使用 `scripts/install-source.mjs`（勿只链接主包）。

Browser sources live in two places: the main package's `src/client.js` + `src/**` (`INLINE_MODULES` in `scripts/build-client.mjs`) and each standalone package's `packages/<pkg>/src/**` (recipe: `packages/<pkg>/client.build.json`). **Never hand-edit or commit build artifacts** — `lib/client.js`, the sub-package artifacts, `docs/images` — and run `npm run build` after editing any of those sources, before verification. Avoid backticks in `src/styles.js` comments. Host edits in `lib/*.js` require restarting DSH; use `scripts/install-source.mjs` for full local dev installs.

## 3. 验证分级与文档边界 / Verification & ADR-0017

- 按本次 PR **完整差异**选路径：纯文档白名单改动走 `node scripts/ci-routing.mjs docs`；任何代码、依赖、CI 或生成契约改动走 `npm run verify:all`（硬档 `npm run verify` 必全绿）。改动局部模块时先查 [`docs/GUARD-MAP.md`](./docs/GUARD-MAP.md)。
- 遵循 [ADR-0017](./docs/adr/0017-code-is-truth-docs-reference-source.md)：实现机制写在源码文件头注释；文档只引用 `路径:符号` 或复算命令，不复制会漂的清单、默认值或行数；**禁止手改生成物**（`docs/ROUTE-INDEX.md`、`docs/GUARD-MAP.md`、`docs/TOKEN-CONTRACT.md`）。

Route checks by the full PR diff: use `node scripts/ci-routing.mjs docs` for doc-only allowlisted edits, and `npm run verify:all` (hard gate `npm run verify`) whenever code, deps, CI, or generated contracts change; check [`docs/GUARD-MAP.md`](./docs/GUARD-MAP.md) for targeted guards. Follow [ADR-0017](./docs/adr/0017-code-is-truth-docs-reference-source.md): keep mechanisms in source header comments, reference `path:symbol` instead of copying drifting counts/lists, and never hand-edit generated contracts (`ROUTE-INDEX.md`, `GUARD-MAP.md`, `TOKEN-CONTRACT.md`).
