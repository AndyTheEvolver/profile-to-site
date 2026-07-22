# 内容格式

所有人物内容都放在一个兼容目录中。默认目录是 `content/`；全新 clone 中它刻意为空，由首次生成流程创建资料。自动验收使用的虚拟资料只放在 `tests/fixtures/`，不会作为默认网站 Demo。

## `profile.yaml`

必填字段：

- `name`：人物公开姓名。
- `displayName`：页面重点展示的名字或昵称。
- `role`：职业或创作者身份。
- `tagline`：首页主张。
- `intro`：一段简短介绍。
- `bio`：关于页面的段落数组。
- `seo.title` 和 `seo.description`；描述需为 20–180 个字符。

可选字段包括：

- `avatar`：以 `/` 开头的 `public/` 本地素材路径；没有头像时省略。
- `email`：公开联系邮箱；不希望公开时省略。
- `language`：页面语言标签，例如 `zh-CN` 或 `en`；省略时默认 `zh-CN`。
- `socials`：社交链接数组，可以为空或省略。
- `location`、`availability`、`skills`、`highlights` 和 `notice`。

头像、邮箱、地区和社交链接都不是为了通过构建而必须公开的资料。不能给未知字段填 `TODO`、`example.com` 或其他看似有效的假值。

```yaml
name: Alex Lin
displayName: Alex
role: AI 产品工程师
tagline: 把模糊想法做成真实产品。
intro: 我设计并构建面向创作者的 AI 工具。
bio:
  - 第一段个人经历。
  - 第二段工作方式。
language: zh-CN
seo:
  title: Alex Lin — AI 产品工程师
  description: Alex 的个人网站，收录 AI 产品工程、创作工具与项目案例。
```

`avatar`、`email` 与 `socials` 只在用户提供了准备公开的真实值时添加；不知道就直接省略，不要从文档补一个示例值。

## `design.yaml`

这份文件记录设计访谈的结论，并为默认展示层提供基础色板。Agent 仍然可以继续修改 `src/site/`，不能把它当作预制主题选择器。

```yaml
direction: editorial
tone: calm-confident
colorScheme: light
density: spacious
motion: subtle
heroLayout: split
projectLayout: grid
palette:
  background: "#f4efe6"
  surface: "#fffaf2"
  text: "#171512"
  muted: "#716b61"
  accent: "#d94f2b"
  line: "#d8d0c3"
principles:
  - 内容优先
  - 避免装饰性噪音
```

`principles` 必须有 1–6 条；颜色必须是完整的六位十六进制值。这里的枚举与字段以 `src/core/schema.ts` 为准。阶段 2 会暂时使用保留值 `direction: pending-art-direction`，让内容可以先通过校验；它不能作为最终设计。正式预览、构建、QA 和 `npm run check` 都会拒绝该值，用户选定 A/B/C 后必须覆盖完整设计结论。

## 项目 Markdown（可选）

项目数量可以为 0。没有真实项目时，保持 `content/projects/` 为空即可（需要 Git 跟踪目录时可保留 `.gitkeep`）；不要为了填满首页而虚构案例。只有文章、没有项目的资料集是有效输入，展示层应根据实际内容隐藏项目导航和项目区块。

文件名就是 URL slug，例如 `content/projects/agent-workbench.md` 对应 `/projects/agent-workbench/`。

```markdown
---
title: Agent Workbench
summary: 帮助团队把模糊的 AI 工作流需求转成可以反复验证的实验平台。
date: 2026-04-12
order: 1
status: shipped
featured: true
tags:
  - AI
  - Developer Tools
---

项目背景、过程、选择和结果。正文不能为空。
```

`summary` 需为 20–180 个字符，`tags` 至少有一项。`status` 只能是 `shipped`、`in-progress` 或 `archived`。`cover` 和 `links` 只在有真实素材或真实 URL 时添加，否则省略。

`date` 使用 `YYYY-MM-DD`。构建会按纯日期处理，不因用户电脑所在时区而提前或延后一天。缺少日期、摘要、状态或正文的项目不能用假值凑齐，应先记入 `content/TODO.md`。

## 文章 Markdown（可选）

文章数量也可以为 0。没有真实文章时，保持 `content/articles/` 为空或让目录不存在即可（需要 Git 跟踪目录时可保留 `.gitkeep`）；不要创建占位 Markdown。`draft: true` 的真实文章不会出现在网站或 RSS 中，但 Markdown 和它引用的素材仍可能随 Git 提交，因此它只适合“源码可以公开、暂时不上站”的内容，不是隐私保护。保密、未授权或不能公开的稿件与素材必须留在仓库外。

```markdown
---
title: 我如何整理一个 AI 项目
summary: 记录如何把一项模糊的 AI 实验整理成结构清楚、可以复用的项目案例。
date: 2026-05-01
tags:
  - AI
  - Writing
draft: false
---

文章正文。
```

`summary` 需为 20–180 个字符；文章标签可以为空。日期使用 `YYYY-MM-DD`，正文不能为空。

## 本地素材

内容中的 `/images/example.svg` 指向 `public/images/example.svg`。校验命令会检查文件是否真实存在。外部项目链接必须是完整的 `https://` URL。

当前人物的新素材建议统一放在 `public/images/profile/`。必须复制实际获准公开的文件，不能使用 symlink 或 Windows junction 指向本机其他文件或目录；构建会在 Vite 复制前拒绝整个 `public/` 树中的链接。正式构建只保留成品实际引用的 public 素材，避免 fixture 或上一位人物的文件进入 `dist/`；内容阶段仍应精确清理已确认不再使用的个人文件。

如果 public 中的 SVG、CSS 或 manifest 还引用其他 public 文件，内部引用也必须写成以 `/` 开头的完整根路径，例如 `/images/profile/texture.png`，不能写 `./texture.png`。这样构建器才能精确保留依赖而不因同名文件误带私人素材；简单代码生成 SVG 更推荐把图形直接内联。

## `content/TODO.md`（可选）

这个文件只用于记录尚未确认或缺少必填字段的非敏感任务，例如“等待论文正式标题”或“以后补职业头像”。它不是 Content Collection，不会出现在网站，但仍可能随 Git 提交到公开仓库，因此不能写入用户明确不公开的邮箱、单位、论文细节或其他真实值。

公开普通文字若必须暂时占位，应写成醒目的 `[待补充：具体内容]`。邮箱、URL、日期、素材路径、论文编号等结构化字段不能使用占位字符串；未知时省略可选字段，或只在 `TODO.md` 写一条不含敏感值的待补任务描述。

如果用户明确希望只在当前电脑保存少量私人备忘，可以写入已被 `.gitignore` 排除的 `content/PRIVATE_NOTES.md`，但必须提醒：它不会被提交或同步到另一台电脑，也不应存放完整私密稿件或附件。默认不要创建该文件，也不要把用户标记“不公开”的值落盘。
