# Profile to Site / 个人网站工作流

Profile to Site 把“建立个人数字身份”做成一套可复用流程：你提供真实资料、项目或文章，一个能操作本地仓库的编程 Agent 负责采访、整理内容、给出三套可视方案，并生成可持续用 Markdown 更新的静态个人网站。

它不是只能换颜色和头像的固定主题：

- 稳定内核负责内容 Schema、Markdown 加载、路由、校验、构建和测试。
- 开放展示层允许 Agent 在首次生成时自由修改组件、布局、字体、颜色、图形和动效。

终点是本地 `dist/` 静态文件。本仓库不处理部署、域名或托管。

仓库刻意以空白状态发布：`content/` 中没有默认人物、项目或文章，`public/` 中也没有个人头像。用户 clone 后启动的是自己的首次生成流程，不需要先删除别人的 Demo。

> 注意：同一个本地仓库不要同时运行多个生成、更新或构建任务，否则它们会共用 YAML、展示组件、缓存和 `dist/`。同一任务可以另开终端保持预览服务；制作另一个网站时，请使用另一个独立 clone/目录。

## 运行前提：编程 Agent harness

最低要求不是某个模型品牌，而是当前 Agent 能够：

1. 读取、搜索和修改本地仓库文件。
2. 执行 Shell 命令，包括安装依赖、测试、构建和启动本地服务器。
3. 在同一任务里持续与用户确认内容和设计。

可以使用 Codex、Claude Code、OpenCode，或由 Claude、Kimi、GLM 等代码模型驱动、具备相同本地能力的同类 harness。本项目不按底层模型分叉流程，也不把网页聊天列入支持范围。

浏览器自动化、截图、图片理解和图片生成都是可选增强。没有这些能力时，Agent 会照常生成三个本地 HTML 设计预览并给出 URL，由你在系统浏览器中选择。

更多兼容边界见 [`docs/AGENT_COMPATIBILITY.md`](docs/AGENT_COMPATIBILITY.md)。

## 从 GitHub 开始

### 0. 准备环境

需要安装：

- Git。
- Node.js `22.12.0` 或更高版本。
- 一个满足上面最低能力的编程 Agent。

先检查：

```bash
git --version
node -v
npm -v
```

仓库带有 `.nvmrc`。使用 nvm 时可运行：

```bash
nvm install
nvm use
```

### 1. 建立自己的仓库

准备长期使用时，推荐在 GitHub 仓库页面点击 **Use this template**，创建你自己的仓库，再克隆新仓库：

```bash
git clone <你的仓库地址>
cd <你的仓库目录>
```

只想先体验或进行陌生读者测试，也可以直接克隆原仓库：

```bash
git clone https://github.com/Skyward666/profile-to-site.git
cd profile-to-site
```

直接 clone 原仓库不会自动变成你自己的可推送仓库；这正是 **Use this template** 与普通 clone 的区别。

### 2. 检查环境并安装依赖

```bash
npm run preflight
npm ci
```

`npm ci` 按锁定版本安装，适合从全新 clone 开始。Node 版本过低时，中文环境检查会在安装前停止并告诉你如何升级。

建议在改资料前先跑一次基线：

```bash
npm run check:template
```

它会确认仓库仍是无 Demo 的空白起点，并用 `tests/fixtures/` 中不会上站的内部资料验证 Schema、类型、构建和内容隔离。这样可以先区分“电脑环境问题”和“个性化修改问题”。合法的空项目/空文章夹具可能触发 Astro 的 empty collection 提示；脚本会提前说明，最终以命令退出状态为准。

### 3. 交给编程 Agent

在编程 Agent 中打开仓库目录，只发送：

```text
请完整读取并严格执行 prompts/00-start.md，从第一阶段开始。
```

Agent 会分阶段读取提示，不需要你手工编辑 YAML、Markdown 或组件：

1. 询问公开身份、目标读者、网站语言、隐私选择和真实内容库存。
2. 展示一份事实摘要；你确认后才写入公开资料。
3. 用普通人能回答的问题了解设计偏好。
4. 生成 A/B/C 三套真实本地 HTML 预览，而不是终端 ASCII、文本线框、三段风格描述或同一模板换色；自动校验通过后才会交给你选择。
5. 你选择一个基础方向后，Agent 定制网站并启动本地预览。
6. Agent 停止旧服务器，运行当前网站与三类内部 fixture 的构建矩阵、失败 fixture、内容隔离和最终 QA。

头像、邮箱、社交链接、项目和文章都可以为空。Agent 不应为了版面或校验虚构内容。

### 4. 查看三套设计

设计阶段会临时生成：

```text
public/design-options/index.html
public/design-options/a.html
public/design-options/b.html
public/design-options/c.html
```

Agent 使用 `npm run dev:design` 启动设计预览。该命令会先确认四个文件包含真实内容、响应式 CSS、三种不同结构或布局，以及能实际切换 `1440px`/`390px` 的 A/B/C 比较台；只有 `npm run validate:design-options` 通过才会启动服务器。裸 ASCII、HTML 包裹的文本线框、同模板只换颜色、无效 iframe、装饰按钮、Markdown 表格和口头描述都不会通过。Astro 在识别到编程 Agent 时可能自动把服务放到后台，因此命令很快返回不代表服务已停止；Agent 会用 `npm run dev:status` 确认状态，失败时查看 `npm run dev:logs`，选定方向后再运行 `npm run dev:stop`。harness 配有浏览器工具时可以直接协助检查；只有文件和终端能力时，也能生成页面和启动服务器，你只需在系统浏览器打开 URL。选定方向后，临时设计目录会被删除，正式构建也会阻止它混入成品。

### 5. 查看最终静态网站

最终自动验收：

```bash
npm run check
```

通过后，静态文件位于 `dist/`。首次生成流程只启动视口检查台：

```bash
npm run qa:viewport
```

终端会同时显示“检查工具”和“静态网站”两个临时地址。检查工具可以输入页面路径并一键切换 `1440`、`1024`、`768`、`390` 四个尺寸，不需要 DevTools。不要同时再运行 `npm run preview`，也不要直接双击 `dist/index.html`，因为根路径链接需要 HTTP 服务器。

有浏览器/截图能力时 Agent 会留下截图和报告；没有时由你在这个检查台人工确认。没有证据或你的确认时，Agent 不能声称视觉检查已经完成。确认结束后 Agent 会停止 QA 服务，所以旧地址会失效；以后重新查看只需再次运行 `npm run qa:viewport`。如果不需要四视口检查、只想普通浏览最终网站，也可以单独运行 `npm run preview`。

到这里工作流结束，不会询问 Vercel、域名或其他部署选项。

## 以后如何更新

- 新增或更新项目：把 [`prompts/06-update-project.md`](prompts/06-update-project.md) 交给 Agent。
- 新增或更新文章：把 [`prompts/07-add-article.md`](prompts/07-add-article.md) 交给 Agent。
- 日常更新只改内容；只有你明确要求重新设计时才修改展示层。

新增、删除或调整项目和文章时，不需要手工修改页面组件。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run preflight` | 检查 Node.js 版本并给出中文错误 |
| `npm run dev` | 阶段 4 启动正式站点定制预览；设计仍为暂存态时会拒绝启动 |
| `npm run dev:design` | 阶段 3 验证 A/B/C HTML 后启动设计方案预览；允许设计暂存态 |
| `npm run dev:status` | 确认开发预览是否仍在运行，并显示实际 URL |
| `npm run dev:logs` | 即使后台子进程启动失败，也读取 `.astro/dev.log` 并解释端口权限错误 |
| `npm run dev:stop` | 明确停止当前仓库的开发预览 |
| `npm run preview` | 日后只想普通浏览时，通过本地 HTTP 查看 `dist/` |
| `npm run qa:viewport` | 首次验收入口：启动最终 `dist/` 与中文四视口检查台 |
| `npm run validate:content` | 校验当前人物内容 |
| `npm run validate:final-state` | 确认用户已经选定设计方向，供正式预览、构建与总验收使用 |
| `npm run validate:design-options` | 确认 A/B/C 是离线响应式页面、结构/布局不同，且比较台有真实 iframe 与视口切换 |
| `npm test` | 验证正确与错误 fixture、日期和构建安全行为 |
| `npm run build` | 构建当前人物到 `dist/` |
| `npm run check:template` | 新 clone 基线：确认仓库无 Demo，并用内部 fixture 验证工作流 |
| `npm run check` | 个人站生成后：校验当前网站、三套内部 fixture 和内容/素材隔离 |

正式总验收覆盖当前生成的网站，以及内部的项目型、文章型和 0 项目/0 文章最小资料。内部夹具只位于 `tests/fixtures/`，不会作为 Demo 出现在默认网站；隔离断言通过后会删除三套夹具构建目录，只保留当前网站的 `dist/`。

## 内容目录

```text
content/
├── projects/.gitkeep
└── articles/.gitkeep
```

这是 clone 后的刻意空白状态。首次流程会按确认结果创建 `profile.yaml`、`design.yaml`、可选的 `TODO.md`，以及需要发布的 Markdown：

- `profile.yaml`：公开资料、可选联系方式和 SEO 文案。
- `design.yaml`：设计访谈结论，不是固定主题选择器。
- `projects/*.md`：可选项目；文件名就是 URL slug。
- `articles/*.md`：可选文章；`draft: true` 不会上站，但文件仍可能随 Git 提交。
- `TODO.md`：不能通过 Schema 或尚未确认的非敏感任务；不进网站但可能被 Git 提交。

具体字段见 [`docs/CONTENT_SCHEMA.md`](docs/CONTENT_SCHEMA.md)，完整边界见 [`docs/MVP_SPEC.md`](docs/MVP_SPEC.md)。

## 占位符、隐私和素材

- 未知邮箱、URL、日期和图片路径应省略，不能填 `example.com` 或假的值。
- 必须暂留的公开文字使用醒目的 `[待补充：……]`，最终交付会列出。
- 缺少必填事实的项目或文章先写入 `content/TODO.md`，而不是伪造完整条目。
- `TODO.md` 也可能出现在公开 GitHub，只能写“补充日期”一类任务，不能写用户明确不公开的真实值；本机私密备忘只能在明确同意后放进已忽略的 `content/PRIVATE_NOTES.md`。
- `draft: true` 不是保密功能，只适合“源码可以公开、暂时不上站”的文章。保密、未授权或不能公开的稿件与素材不要复制进 `content/` 或 `public/`；`PRIVATE_NOTES.md` 也只适合少量本机备忘，不用于保存完整私密稿件或附件。
- 头像和公开联系方式都不是必填项；没有时页面会自动适配。
- 构建会清理未被成品引用的旧人物图片，Agent 也必须在内容阶段精确清理旧 Markdown 与个人素材。
- 放入 `public/` 的素材必须是实际文件，不能用 symlink 或 Windows junction 指向本机其他位置；构建会在复制前拒绝链接，避免把外部目录误带进 `dist/`。

## `SITE_URL` 与本地边界

本项目不负责部署。未设置 `SITE_URL` 时，canonical、RSS 和 sitemap 使用保留地址 `https://profile-to-site.invalid`，本地网站仍可正常查看。这个地址明确不可上线，避免把 `example.com` 误当成真实站点。

如果以后你在仓库外自行决定真实线上地址，可复制 `.env.example` 为 `.env` 并填写 `SITE_URL` 后重新构建；这不是本工作流的必需步骤。

## 常见问题

### Node 版本不够

按错误提示升级到 Node.js 22.12.0 以上；有 nvm 时运行 `nvm install && nvm use`。

### Agent 看不到文件或不能运行命令

检查当前 harness 是否已经打开正确仓库，以及文件写入与 Shell 权限是否开启。本项目只支持编程 Agent harness，不为网页聊天提供另一套流程。

### 可以同时生成或构建两个网站吗

不要在同一个本地仓库里这样做。不同任务会共用资料、样式、缓存和构建目录；请复制或 clone 到两个独立目录后分别运行。同一任务为了保持预览而另开终端没有问题，但进入下一次构建前要先运行 `npm run dev:stop`，并停止仍在前台运行的 `npm run qa:viewport`。

### 本地地址拒绝连接

三套设计阶段重新运行 `npm run dev:design`，正式站点定制阶段重新运行 `npm run dev`，再用 `npm run dev:status` 查看当前地址；不要用普通 `dev` 替代 `dev:design`，否则会绕过三套 HTML 的启动门禁。后台启动失败时可运行 `npm run dev:logs`。首次最终验收运行 `npm run qa:viewport`；日后只想普通浏览则运行 `npm run preview`。前台服务需要保持终端窗口打开，并使用终端最新显示的端口。Agent 报告地址前应先确认 HTTP 200；如果它的前台任务有超时，就让它延长超时或由你在独立终端运行本阶段原命令。

### 构建失败后还看到旧网页

构建脚本会在开始与失败时清理目标 `dist*`，避免旧产物冒充成功结果。修复错误后重新运行构建和预览，不要依赖旧标签页缓存。

## 编程 Agent 的修改边界

首次生成时可以自由修改：

- `src/site/components/`
- `src/site/layouts/`
- `src/site/styles/`
- `src/pages/*.astro` 中的展示标记与区块顺序
- `public/` 中的展示素材

除非在维护工作流本身，否则不要修改：

- `src/core/`
- `src/content.config.ts`
- `scripts/`
- `tests/`
- `src/pages/` 的路由文件名、`getStaticPaths`、内容加载、SEO 元数据和按内容显隐的契约

允许调整页面构图，不等于允许改变 URL 或数据行为；需要复用的展示逻辑应放进 `src/site/`。展示组件不得硬编码人物姓名、项目数、文章数或社交链接，所有事实来自内容文件。

## 陌生读者测试

在另一台电脑从零开始时，用 [`docs/READER_TEST.md`](docs/READER_TEST.md) 记录环境、Agent 产品、仓库 commit、耗时、提问轮数、人工干预、三方案比较和构建结果。

## License

代码和仓库内原创模板素材使用 [MIT License](LICENSE)。使用者需要自行确认其放入网站的文字、图片、姓名、商标和其他内容具有适当授权。
