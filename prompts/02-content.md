# 阶段 2：生成结构化内容

目标：把用户确认的事实写入内容文件，形成以后持续更新的唯一事实来源；不能把待补信息伪装成已经公开的事实。

## 写入前

1. 完整阅读 `docs/CONTENT_SCHEMA.md` 和 `src/core/schema.ts`。
2. 只使用上一阶段已经确认公开的事实。
3. 先列出准备替换、创建、移动或删除的精确文件；不要清理范围不明的用户文件。

## 执行步骤

1. 用确认资料替换 `content/profile.yaml`。`avatar`、`email`、`location`、`availability` 和 `socials` 都可以省略或为空；不要填假的邮箱、URL 或素材路径。
2. 只为事实完整、用户确认存在的项目创建 `content/projects/<slug>.md`；项目可以为 0。
3. 只为用户确实提供或明确要求基于真实材料整理的文章创建 `content/articles/<slug>.md`；文章可以为 0，只有文章也可以继续。
4. 把尚未确认、不能通过 Schema 的事项以不含敏感值的任务描述写入 `content/TODO.md`。它不进网站但可能被提交到公开 GitHub。明确“不公开”的真实值不得落盘；只有用户明确要求保留本机私人备忘时，才可写入已被 gitignore 的 `content/PRIVATE_NOTES.md`。
5. 接收内容时按实际能力使用：在当前 Agent 任务中粘贴、附加文件、提供本地路径或无需登录的 URL。读取失败就说明原因并请用户换一种方式，不能凭标题猜正文。
6. 用户提供图片时，将最终使用的文件复制到 `public/images/profile/` 下的稳定名称，并更新引用。没有头像时保持字段缺失；用户选择中性占位图时，可写一个简单的本地 SVG，不要求图片生成工具。
7. 全新 clone 的 `content/` 刻意为空，不含待替换的模板人物。若这是已有站点的重新生成，精确删除上一位人物的可发布 Markdown 和已经确认不再使用的个人素材，避免旧姓名、项目、文章或图片混入新网站；若 `git status --short` 已有修改或无法确认所有权，删除前必须另行征得用户确认。删除任何 public 文件前，先用 harness 内置搜索，或 `rg`、`git grep`、PowerShell 等当前环境可用的等价方式，在 `content`、`tests/fixtures`、`src` 和 `public` 的其他文件中查找完整路径（排除目标文件自身）；public 下的 SVG、CSS 与 webmanifest 也可能引用另一个素材。搜不到或无法确认所有权就不删除。`public/favicon.svg`、`public/images/og-default.svg` 和 `public/images/fixtures/` 是核心/验收素材，绝不能当成个人资料删除。
8. 在阶段 3 选择前，把 `content/design.yaml` 写成下面固定的中性暂存值。它只为通过校验，不代表用户偏好，也不能作为三套方案的设计依据；选定方案后必须完整覆盖：

```yaml
direction: pending-art-direction
tone: neutral
colorScheme: light
density: comfortable
motion: none
heroLayout: stacked
projectLayout: list
palette:
  background: "#f4f1ea"
  surface: "#fffdf8"
  text: "#22211e"
  muted: "#726f68"
  accent: "#d65a31"
  line: "#d8d2c7"
principles:
  - 等待阶段 3 选择
```

## 占位与草稿规则

- 公开普通文字可以在用户明确同意时使用 `[待补充：具体内容]`，并在最终交付中逐项列出。
- 邮箱、URL、日期、头像路径、论文编号等结构化字段禁止使用 `TODO`、`example.com` 或虚构值；未知就省略。
- 项目缺少必填日期、状态、摘要或正文时，不创建公开项目文件，只在 `content/TODO.md` 记“补充某项目日期”一类任务，不写尚未公开的真实值。
- 只有当文章源码和素材本身可以公开、只是暂时不上站时，才使用 `draft: true`。它仍可能随 Git 提交，不是保密功能；保密、未授权或不能公开的稿件与素材不得复制进 `content/` 或 `public/`，应留在仓库外。没有正文或日期时仍应只记入待办。
- 不创建假论文、假雇主、假指标、假客户或“示例成果”来填空。

## 写作要求

- 首页 tagline 是一句具体主张，不写“热爱生活、保持好奇”一类通用口号。
- 项目摘要说明它解决什么问题以及为什么值得看。
- 项目正文优先描述背景、判断、过程和结果。
- 保留用户自己的语言特征，避免统一的 AI 宣传腔、过多排比和空泛自我评价。
- UI 与正文语言遵循 `profile.yaml` 的 `language`；默认 `zh-CN`。

## 验收与交接

运行：

```bash
npm run validate:content
```

然后告诉用户：

- 已生成的资料文件。
- 实际可发布项目数和文章数。
- 省略的头像/联系方式。
- `content/TODO.md` 中仍需补充的事项。
- 已使用和已清理的个人素材。

校验通过后直接读取 `prompts/03-art-direction.md`。本阶段不需要再次要求用户确认已经在阶段 1 确认过的同一批事实；只有发现矛盾或新增事实时再询问。
