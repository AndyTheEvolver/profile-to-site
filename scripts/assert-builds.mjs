import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { parse } from 'yaml';

const projectRoot = process.cwd();

const templateOnly = process.argv.slice(2).includes('--template');

const fixtureBuildSpecs = [
  {
    label: '内部项目型夹具',
    contentDirectory: 'tests/fixtures/project-site',
    outputDirectory: 'dist-fixture-project',
  },
  {
    label: '内部文章型夹具',
    contentDirectory: 'tests/fixtures/article-site',
    outputDirectory: 'dist-fixture-article',
  },
  {
    label: '内部最小资料夹具',
    contentDirectory: 'tests/fixtures/profile-site',
    outputDirectory: 'dist-fixture-profile',
  },
];

const buildSpecs = templateOnly
  ? fixtureBuildSpecs
  : [
      { label: '当前网站资料', contentDirectory: 'content', outputDirectory: 'dist' },
      ...fixtureBuildSpecs,
    ];

async function exists(relativePath) {
  try {
    await access(path.join(projectRoot, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function markdownFiles(directory) {
  const absoluteDirectory = path.join(projectRoot, directory);
  let entries;
  try {
    entries = await readdir(absoluteDirectory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }

  const nested = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return markdownFiles(relativePath);
    return /\.mdx?$/i.test(entry.name) ? [relativePath] : [];
  }));

  return nested.flat().sort();
}

async function allFiles(directory) {
  const absoluteDirectory = path.join(projectRoot, directory);
  let entries;
  try {
    entries = await readdir(absoluteDirectory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }

  const nested = await Promise.all(entries.map(async (entry) => {
    const relativePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return allFiles(relativePath);
    return [relativePath];
  }));

  return nested.flat().sort();
}

async function collectionSlugs(contentDirectory, collection, includeDrafts = true) {
  const collectionDirectory = path.join(contentDirectory, collection);
  const files = await markdownFiles(collectionDirectory);
  const slugs = [];

  for (const file of files) {
    if (!includeDrafts) {
      const source = await readFile(path.join(projectRoot, file), 'utf8');
      if (matter(source).data.draft === true) continue;
    }

    slugs.push(path.relative(collectionDirectory, file).replace(/\\/g, '/').replace(/\.mdx?$/i, ''));
  }

  return slugs;
}

async function readProfile(contentDirectory) {
  const source = await readFile(path.join(projectRoot, contentDirectory, 'profile.yaml'), 'utf8');
  return parse(source);
}

async function publishedSourceText(contentDirectory) {
  const sources = [await readFile(path.join(projectRoot, contentDirectory, 'profile.yaml'), 'utf8')];
  for (const collection of ['projects', 'articles']) {
    for (const file of await markdownFiles(path.join(contentDirectory, collection))) {
      const source = await readFile(path.join(projectRoot, file), 'utf8');
      if (collection === 'articles' && matter(source).data.draft === true) continue;
      sources.push(source);
    }
  }
  return sources.join('\n').replace(/\s+/g, ' ');
}

function addMarker(markers, value, minimumLength = 4) {
  if (typeof value === 'string') {
    const marker = value.trim().replace(/\s+/g, ' ');
    if (marker.length >= minimumLength) markers.add(marker);
    return;
  }

  if (Array.isArray(value)) {
    for (const entry of value) addMarker(markers, entry, minimumLength);
    return;
  }

  if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) addMarker(markers, entry, minimumLength);
  }
}

function bodyMarkers(source) {
  const markers = [];
  for (const block of source.split(/\n\s*\n/)) {
    const plain = block
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_~`>]/g, '')
      .trim()
      .replace(/\s+/g, ' ');
    if (plain.length >= 24) markers.push(plain);
  }
  return markers;
}

async function referencedAssets(contentDirectory, draftsOnly = false) {
  const profile = await readProfile(contentDirectory);
  const assets = new Set(!draftsOnly && typeof profile.avatar === 'string' ? [profile.avatar] : []);

  for (const collection of ['projects', 'articles']) {
    for (const file of await markdownFiles(path.join(contentDirectory, collection))) {
      const source = await readFile(path.join(projectRoot, file), 'utf8');
      const data = matter(source).data;
      const isDraft = collection === 'articles' && data.draft === true;
      if (draftsOnly !== isDraft) continue;
      const cover = data.cover;
      if (typeof cover === 'string') assets.add(cover);
    }
  }

  return [...assets].sort();
}

async function contentMarkers(contentDirectory, draftsOnly = false) {
  const profile = await readProfile(contentDirectory);
  const markers = new Set();
  if (!draftsOnly) {
    addMarker(markers, profile.name, 1);
    addMarker(markers, profile.displayName, 1);
    addMarker(markers, profile.email, 1);
    for (const key of [
      'role',
      'tagline',
      'intro',
      'bio',
      'avatar',
      'email',
      'location',
      'availability',
      'skills',
      'socials',
      'highlights',
      'notice',
      'seo',
    ]) addMarker(markers, profile[key]);
  }

  for (const collection of ['projects', 'articles']) {
    for (const file of await markdownFiles(path.join(contentDirectory, collection))) {
      const source = await readFile(path.join(projectRoot, file), 'utf8');
      const parsed = matter(source);
      const data = parsed.data;
      const isDraft = collection === 'articles' && data.draft === true;
      if (draftsOnly !== isDraft) continue;
      for (const key of ['title', 'summary', 'cover', 'links']) addMarker(markers, data[key]);
      for (const marker of bodyMarkers(parsed.content)) addMarker(markers, marker);
    }
  }

  return [...markers].sort();
}

async function generatedText(outputDirectory) {
  const textExtensions = new Set(['.css', '.html', '.js', '.json', '.mjs', '.svg', '.txt', '.xml']);
  const files = (await allFiles(outputDirectory))
    .filter((file) => textExtensions.has(path.extname(file).toLowerCase()));
  return (await Promise.all(files.map((file) => readFile(path.join(projectRoot, file), 'utf8')))).join('\n');
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generatedTextContains(text, marker) {
  const candidates = new Set([marker, escapeHtml(marker)]);
  return [...candidates].some((candidate) => {
    if (/^[A-Za-z0-9_-]{1,3}$/.test(candidate)) {
      return new RegExp(`(^|[^A-Za-z0-9])${escapeRegex(candidate)}([^A-Za-z0-9]|$)`).test(text);
    }
    return text.includes(candidate);
  });
}

function hasHref(html, href) {
  return html.includes(`href="${href}"`);
}

const builds = await Promise.all(buildSpecs.map(async (spec) => ({
  ...spec,
  profile: await readProfile(spec.contentDirectory),
  projects: await collectionSlugs(spec.contentDirectory, 'projects'),
  articles: await collectionSlugs(spec.contentDirectory, 'articles', false),
  allArticles: await collectionSlugs(spec.contentDirectory, 'articles'),
  assets: await referencedAssets(spec.contentDirectory),
  draftAssets: await referencedAssets(spec.contentDirectory, true),
  markers: await contentMarkers(spec.contentDirectory),
  draftMarkers: await contentMarkers(spec.contentDirectory, true),
  publishedSourceText: await publishedSourceText(spec.contentDirectory),
})));

for (const build of builds) {
  const { label, outputDirectory, profile, projects, articles, allArticles } = build;

  assert.equal(
    await exists(path.join(outputDirectory, 'design-options')),
    false,
    `${label}错误地包含临时 design-options 目录`,
  );

  for (const route of ['index.html', 'about/index.html', 'projects/index.html', 'articles/index.html', 'rss.xml', '404.html']) {
    assert.equal(await exists(path.join(outputDirectory, route)), true, `${label}缺少 ${route}`);
  }
  for (const asset of ['favicon.svg', 'images/og-default.svg']) {
    assert.equal(await exists(path.join(outputDirectory, asset)), true, `${label}缺少核心素材 ${asset}`);
  }

  for (const slug of projects) {
    assert.equal(
      await exists(path.join(outputDirectory, 'projects', slug, 'index.html')),
      true,
      `${label}缺少项目：${slug}`,
    );
  }

  for (const slug of articles) {
    assert.equal(
      await exists(path.join(outputDirectory, 'articles', slug, 'index.html')),
      true,
      `${label}缺少文章：${slug}`,
    );
  }

  const draftArticles = allArticles.filter((slug) => !articles.includes(slug));
  const rss = await readFile(path.join(projectRoot, outputDirectory, 'rss.xml'), 'utf8');
  const sitemap = await readFile(path.join(projectRoot, outputDirectory, 'sitemap-0.xml'), 'utf8');
  for (const slug of draftArticles) {
    assert.equal(
      await exists(path.join(outputDirectory, 'articles', slug, 'index.html')),
      false,
      `${label}错误地发布了草稿文章：${slug}`,
    );
    assert.equal(rss.includes(`/articles/${slug}/`), false, `${label}的 RSS 包含草稿文章：${slug}`);
  }
  for (const asset of build.draftAssets.filter((candidate) => !build.assets.includes(candidate))) {
    assert.equal(
      await exists(path.join(outputDirectory, asset.replace(/^\//, ''))),
      false,
      `${label}泄漏了草稿文章素材：${asset}`,
    );
  }

  const home = await readFile(path.join(projectRoot, outputDirectory, 'index.html'), 'utf8');
  const about = await readFile(path.join(projectRoot, outputDirectory, 'about', 'index.html'), 'utf8');
  build.generatedText = await generatedText(outputDirectory);
  for (const marker of build.draftMarkers.filter((candidate) => !build.markers.includes(candidate))) {
    if (generatedTextContains(build.publishedSourceText, marker)) continue;
    assert.equal(
      generatedTextContains(build.generatedText, marker),
      false,
      `${label}泄漏了草稿文章文字：${marker}`,
    );
  }
  assert.ok(home.includes(escapeHtml(profile.displayName)), `${label}首页没有使用对应人物资料`);
  assert.equal(home.includes('https://example.com'), false, `${label}首页仍含默认 example.com 元数据`);
  assert.equal(rss.includes('https://example.com'), false, `${label}RSS 仍含默认 example.com 地址`);
  assert.equal(sitemap.includes('https://example.com'), false, `${label}sitemap 仍含默认 example.com 地址`);
  assert.equal(
    sitemap.includes('/projects/</loc>'),
    projects.length > 0,
    `${label}sitemap 的项目索引状态错误`,
  );
  assert.equal(
    sitemap.includes('/articles/</loc>'),
    articles.length > 0,
    `${label}sitemap 的文章索引状态错误`,
  );
  assert.ok(
    home.includes(`<html lang="${profile.language ?? 'zh-CN'}">`),
    `${label}没有使用正确的页面语言`,
  );

  const navigation = home.match(/<nav\b[\s\S]*?<\/nav>/i)?.[0] ?? '';
  assert.equal(hasHref(navigation, '/projects/'), projects.length > 0, `${label}项目导航状态错误`);
  assert.equal(hasHref(navigation, '/articles/'), articles.length > 0, `${label}文章导航状态错误`);

  if (projects.length === 0 && articles.length > 0) {
    assert.equal(hasHref(home, '/articles/'), true, `${label}首页没有文章入口`);
    assert.equal(hasHref(home, '/projects/'), false, `${label}首页仍显示空项目入口`);
  }

  if (projects.length === 0 && articles.length === 0) {
    assert.equal(hasHref(home, '/about/'), true, `${label}首页没有关于页入口`);
    assert.equal(hasHref(home, '/projects/'), false, `${label}首页仍显示空项目入口`);
    assert.equal(hasHref(home, '/articles/'), false, `${label}首页仍显示空文章入口`);
  }

  if (!profile.avatar) {
    assert.equal(home.includes('portrait-frame'), false, `${label}首页仍渲染了空头像框`);
    assert.equal(about.includes('<img'), false, `${label}关于页仍渲染了空头像`);
  }

  if (!profile.email && (profile.socials?.length ?? 0) === 0) {
    assert.equal(home.includes('mailto:'), false, `${label}首页仍渲染了空邮箱链接`);
    assert.equal(about.includes('mailto:'), false, `${label}关于页仍渲染了空邮箱链接`);
    assert.equal(home.includes('contact-panel'), false, `${label}首页仍渲染了空联系区域`);
  }

  if ((profile.language ?? 'zh-CN').toLowerCase().startsWith('en')) {
    assert.doesNotMatch(build.generatedText, /\p{Script=Han}/u, `${label}的英文单语产物仍含中文`);
    assert.equal(hasHref(navigation, '/'), true, `${label}英文导航缺少首页入口`);
    assert.equal(hasHref(navigation, '/about/'), true, `${label}英文导航缺少关于页入口`);
    assert.match(navigation, /aria-label="[^"]+"/i, `${label}英文导航缺少辅助名称`);
    const expectedPrimaryHref = projects.length > 0
      ? '/projects/'
      : articles.length > 0
        ? '/articles/'
        : '/about/';
    assert.equal(hasHref(home, expectedPrimaryHref), true, `${label}英文首页缺少与内容匹配的主要入口`);
    assert.ok(about.includes(escapeHtml(profile.displayName)), `${label}英文关于页缺少人物名称`);
    assert.ok(rss.includes(escapeHtml(profile.displayName)), `${label}英文 RSS 缺少人物名称`);

    if (projects.length > 0) {
      const firstProject = await readFile(
        path.join(projectRoot, outputDirectory, 'projects', projects[0], 'index.html'),
        'utf8',
      );
      assert.equal(hasHref(firstProject, '/projects/'), true, `${label}英文项目详情缺少返回列表入口`);
      assert.match(firstProject, /<time\b[^>]*\bdatetime="[^"]+"/i, `${label}英文项目详情缺少语义化日期`);
    }
  }
}

for (const build of builds) {
  const otherBuilds = builds.filter((candidate) => candidate !== build);
  const ownProjects = new Set(build.projects);
  const ownArticles = new Set(build.articles);
  const ownAssets = new Set(build.assets);
  const ownMarkers = new Set(build.markers);
  const home = await readFile(path.join(projectRoot, build.outputDirectory, 'index.html'), 'utf8');

  for (const other of otherBuilds) {
    if (other.profile.displayName !== build.profile.displayName) {
      assert.equal(
        home.includes(escapeHtml(other.profile.displayName)),
        false,
        `${build.label}首页泄漏了${other.label}的人物资料`,
      );
    }

    for (const slug of other.projects.filter((slug) => !ownProjects.has(slug))) {
      assert.equal(
        await exists(path.join(build.outputDirectory, 'projects', slug, 'index.html')),
        false,
        `${build.label}泄漏了${other.label}的项目：${slug}`,
      );
    }

    for (const slug of other.articles.filter((slug) => !ownArticles.has(slug))) {
      assert.equal(
        await exists(path.join(build.outputDirectory, 'articles', slug, 'index.html')),
        false,
        `${build.label}泄漏了${other.label}的文章：${slug}`,
      );
    }

    for (const asset of other.assets.filter((candidate) => !ownAssets.has(candidate))) {
      assert.equal(
        await exists(path.join(build.outputDirectory, asset.replace(/^\//, ''))),
        false,
        `${build.label}泄漏了${other.label}的 public 素材：${asset}`,
      );
    }

    for (const marker of other.markers.filter((candidate) => !ownMarkers.has(candidate))) {
      if (generatedTextContains(build.publishedSourceText, marker)) continue;
      assert.equal(
        generatedTextContains(build.generatedText, marker),
        false,
        `${build.label}的文本产物泄漏了${other.label}内容：${marker}`,
      );
    }
  }
}

console.log(`✓ ${builds.length} 套构建产物的路由、导航、内容与 public 素材彼此隔离`);
