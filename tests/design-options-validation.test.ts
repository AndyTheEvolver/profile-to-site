import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateDesignOptions } from '../scripts/validate-design-options.mjs';

const optionA = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>方案 A</title>
  <style>
    body { margin: 0; color: #101828; }
    main { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; padding: 3rem; }
    @media (max-width: 700px) { main { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <header><h1 data-content-key="profile:name">同一位创作者的个人网站</h1><p data-content-key="profile:intro">介绍真实经历、作品与长期关注的方向。</p></header>
    <section><h2 data-content-key="section:work">最近作品</h2><p data-content-key="work:summary">这里展示已经确认、可以公开的内容。</p><a data-design-copy href="https://example.com/profile">普通外链</a></section>
  </main>
</body>
</html>`;

const optionB = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>方案 B</title>
  <style>
    body { margin: 0; color: #13291f; }
    main { display: flex; flex-direction: column; min-height: 100vh; padding: 4rem; }
    .work { display: flex; gap: 1rem; }
    @media (max-width: 700px) { .work { flex-direction: column; } }
  </style>
</head>
<body>
  <main>
    <nav data-design-copy><a href="#about">简介</a><a href="#work">作品</a></nav>
    <article id="about"><h1 data-content-key="profile:name">同一位创作者的个人网站</h1><p data-content-key="profile:intro">介绍真实经历、作品与长期关注的方向。</p></article>
    <div class="work" id="work"><section><h2 data-content-key="section:work">最近作品</h2><p data-content-key="work:summary">这里展示已经确认、可以公开的内容。</p></section></div>
  </main>
</body>
</html>`;

const optionC = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>方案 C</title>
  <style>
    body { margin: 0; color: #231942; }
    main { position: relative; min-height: 100vh; overflow: hidden; }
    .intro { position: absolute; inset: 10% 8% auto; width: 60%; }
    @media (max-width: 700px) { .intro { position: static; width: auto; padding: 2rem; } }
  </style>
</head>
<body>
  <main>
    <figure data-design-copy><div aria-hidden="true">C</div><figcaption>创作者档案</figcaption></figure>
    <aside class="intro"><h1 data-content-key="profile:name">同一位创作者的个人网站</h1><p data-content-key="profile:intro">介绍真实经历、作品与长期关注的方向。</p><section><h2 data-content-key="section:work">最近作品</h2><p data-content-key="work:summary">这里展示已经确认、可以公开的内容。</p></section></aside>
  </main>
</body>
</html>`;

const comparison = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>设计方案比较</title>
  <style>
    body { margin: 0; }
    .previews { display: grid; gap: 1rem; overflow: auto; }
    iframe { width: 1440px; min-height: 600px; border: 0; transform-origin: top left; }
  </style>
</head>
<body>
  <nav aria-label="切换预览视口">
    <button type="button" data-width="1440">桌面 1440px</button>
    <button type="button" data-width="390">手机 390px</button>
  </nav>
  <main class="previews">
    <iframe src="a.html" title="方案 A"></iframe>
    <iframe src="b.html" title="方案 B"></iframe>
    <iframe src="c.html" title="方案 C"></iframe>
  </main>
  <script>
    const frames = document.querySelectorAll('iframe');
    document.querySelectorAll('[data-width]').forEach((button) => {
      button.addEventListener('click', () => {
        frames.forEach((frame) => { frame.style.width = button.dataset.width + 'px'; });
      });
    });
  </script>
</body>
</html>`;

async function createValidFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'profile-to-site-design-validation-'));
  await Promise.all([
    writeFile(path.join(root, 'index.html'), comparison, 'utf8'),
    writeFile(path.join(root, 'a.html'), optionA, 'utf8'),
    writeFile(path.join(root, 'b.html'), optionB, 'utf8'),
    writeFile(path.join(root, 'c.html'), optionC, 'utf8'),
  ]);
  return root;
}

test('接受三个结构与布局不同、可离线比较的真实响应式页面', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.doesNotReject(validateDesignOptions(root));
});

test('拒绝以 pre 为主体的 HTML 包装 ASCII 线框', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const asciiPage = optionB.replace(
    /<main>[\s\S]*?<\/main>/,
    '<main><h1>方案 B 的文本草图</h1><pre>+------------------+\\n| HERO  PROJECTS   |\\n+------------------+</pre></main>',
  );
  await writeFile(path.join(root, 'b.html'), asciiPage, 'utf8');

  await assert.rejects(validateDesignOptions(root), /ASCII 线框占据页面主体/);
});

test('真实页面可以把普通代码片段作为内容，而不是把它误判为 ASCII 方案', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'b.html'),
    optionB.replace(
      '</main>',
      '<section data-design-copy><h2>代码示例</h2><pre><code>const profile = await loadProfile();</code></pre></section></main>',
    ),
    'utf8',
  );

  await assert.doesNotReject(validateDesignOptions(root));
});

test('拒绝空样式、空 main 与没有响应式规则的候选页', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'b.html'),
    optionB
      .replace(/<style>[\s\S]*?<\/style>/, '<style>/* 尚未设计 */</style>')
      .replace(/<main>[\s\S]*?<\/main>/, '<main></main>'),
    'utf8',
  );

  await assert.rejects(
    validateDesignOptions(root),
    (error: Error) => {
      assert.match(error.message, /<style> 不能为空/);
      assert.match(error.message, /有标题和实际内容的 <main>/);
      assert.match(error.message, /缺少响应式布局证据/);
      return true;
    },
  );
});

test('拒绝三个同结构页面只替换标题与颜色', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all([
    writeFile(
      path.join(root, 'b.html'),
      optionA.replaceAll('方案 A', '方案 B').replace('#101828', '#1d4ed8'),
      'utf8',
    ),
    writeFile(
      path.join(root, 'c.html'),
      optionA.replaceAll('方案 A', '方案 C').replace('#101828', '#be123c'),
      'utf8',
    ),
  ]);

  await assert.rejects(validateDesignOptions(root), /页面结构和布局规则相同，不能只更换颜色、标题或文案/);
});

test('相同语义 DOM 可以通过不同布局机制形成真实设计差异', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const alternateLayout = optionA
    .replaceAll('方案 A', '方案 B')
    .replace(
      /<style>[\s\S]*?<\/style>/,
      `<style>
        body { margin: 0; color: #164e63; }
        main { display: flex; flex-direction: column; gap: 2rem; padding: 3rem; }
        header { width: min(70rem, 100%); }
        @media (max-width: 700px) { main { padding: 1rem; } }
      </style>`,
    );
  await writeFile(path.join(root, 'b.html'), alternateLayout, 'utf8');

  await assert.doesNotReject(validateDesignOptions(root));
});

test('拒绝通过遗漏、增添或改写事实让某个设计方案显得更好', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'b.html'),
    optionB.replace('这里展示已经确认、可以公开的内容。', '这里展示未经用户确认的新客户与虚构指标。'),
    'utf8',
  );

  await assert.rejects(
    validateDesignOptions(root),
    /data-content-key 与对应文字必须完全一致/,
  );

  await writeFile(
    path.join(root, 'b.html'),
    optionB.replace('</main>', '<p>已帮助 100 家未经确认的客户增长收入。</p></main>'),
    'utf8',
  );
  await assert.rejects(validateDesignOptions(root), /存在未分类可见文字/);
});

test('只重命名 CSS selector 不能冒充新的页面结构或布局', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const classBased = optionA
    .replace('<header>', '<header class="hero">')
    .replace(
      /<style>[\s\S]*?<\/style>/,
      `<style>
        body { margin: 0; color: #101828; }
        main { gap: 2rem; padding: 3rem; }
        .hero { display: grid; grid-template-columns: 1fr 1fr; }
        @media (max-width: 700px) { .hero { grid-template-columns: 1fr; } }
      </style>`,
    );
  const renamed = classBased
    .replaceAll('方案 A', '方案 B')
    .replaceAll('hero', 'masthead')
    .replace('#101828', '#0f766e');
  await Promise.all([
    writeFile(path.join(root, 'a.html'), classBased, 'utf8'),
    writeFile(path.join(root, 'b.html'), renamed, 'utf8'),
  ]);

  await assert.rejects(validateDesignOptions(root), /页面结构和布局规则相同/);
});

test('比较台只认可三个 iframe 的真实 src，不认可注释或重复方案', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'index.html'),
    comparison
      .replace('<iframe src="c.html" title="方案 C"></iframe>', '<iframe src="a.html" title="重复方案 A"></iframe><!-- c.html -->'),
    'utf8',
  );

  await assert.rejects(validateDesignOptions(root), /必须恰好包含三个 iframe，并通过真实 src 分别引用/);
});

test('比较台拒绝只有数字文字但不可操作的视口伪切换', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'index.html'),
    comparison
      .replace(/<nav[\s\S]*?<\/nav>/, '<p>可预览 1440 和 390 两个尺寸</p>')
      .replace(/<script>[\s\S]*?<\/script>/, '<script>const labels = "1440 / 390";</script>'),
    'utf8',
  );

  await assert.rejects(validateDesignOptions(root), /可点击的 1440px 与 390px 两个视口切换按钮/);
});

test('比较台拒绝有按钮但没有更新预览状态的装饰性交互', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'index.html'),
    comparison.replace(
      /<script>[\s\S]*?<\/script>/,
      '<script>document.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => console.log(button.dataset.width)));</script>',
    ),
    'utf8',
  );

  await assert.rejects(validateDesignOptions(root), /必须绑定事件，并实际更新预览宽度或视口状态/);
});

test('候选页允许普通外链，但拒绝外部脚本、样式、字体与图片资源', async (t) => {
  const root = await createValidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.doesNotReject(validateDesignOptions(root), '普通 <a> 外链不应被当成页面资源');

  const externalCases = [
    '<script src="https://cdn.example.com/app.js"></script>',
    '<link rel="stylesheet" href="//cdn.example.com/theme.css">',
    '<img src="https://images.example.com/avatar.png" alt="头像">',
    '<style>@font-face { font-family: Remote; src: url(https://fonts.example.com/font.woff2); }</style>',
  ];
  const original = await readFile(path.join(root, 'b.html'), 'utf8');

  for (const externalResource of externalCases) {
    await writeFile(
      path.join(root, 'b.html'),
      original.replace('</head>', `${externalResource}</head>`),
      'utf8',
    );
    await assert.rejects(validateDesignOptions(root), /禁止加载外部脚本、样式、字体、图片或 iframe/);
  }
});
