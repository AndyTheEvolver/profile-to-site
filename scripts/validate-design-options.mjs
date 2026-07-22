import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const requiredFiles = ['index.html', 'a.html', 'b.html', 'c.html'];
const optionFiles = requiredFiles.slice(1);

function stripComments(source) {
  return source.replace(/<!--[\s\S]*?-->/g, '');
}

function hasTag(source, tag) {
  return new RegExp(`<${tag}\\b`, 'i').test(source);
}

function hasClosingTag(source, tag) {
  return new RegExp(`<\\/${tag}\\s*>`, 'i').test(source);
}

function elementContents(source, tag) {
  return [...source.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi'))]
    .map((match) => match[1]);
}

function openingTags(source, tag) {
  return source.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi')) ?? [];
}

function getAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:["']([^"']*)["']|([^\\s>]+))`, 'i'));
  return match?.[1] ?? match?.[2] ?? null;
}

function visibleText(source) {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:nbsp|ensp|emsp);/gi, ' ')
    .replace(/&(?:lt|gt|amp|quot|apos);/gi, 'x')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasExternalUrl(value) {
  return /(?:^|[\s,("'])(?:https?:)?\/\//i.test(value);
}

function findExternalResources(source) {
  const clean = stripComments(source);
  const issues = [];
  const resourceAttributes = [
    ['script', ['src']],
    ['link', ['href']],
    ['img', ['src', 'srcset']],
    ['source', ['src', 'srcset']],
    ['video', ['src', 'poster']],
    ['audio', ['src']],
    ['iframe', ['src']],
    ['object', ['data']],
    ['embed', ['src']],
    ['image', ['href', 'xlink:href']],
    ['use', ['href', 'xlink:href']],
    ['input', ['src']],
    ['track', ['src']],
  ];

  for (const [tagName, attributes] of resourceAttributes) {
    for (const tag of openingTags(clean, tagName)) {
      for (const attribute of attributes) {
        const value = getAttribute(tag, attribute);
        if (value && hasExternalUrl(value)) issues.push(`<${tagName}> 的 ${attribute}`);
      }
    }
  }

  if (/url\(\s*["']?(?:https?:)?\/\//i.test(clean)) issues.push('CSS url()');
  if (/@import\s+(?:url\(\s*)?["']?(?:https?:)?\/\//i.test(clean)) issues.push('CSS @import');

  return [...new Set(issues)];
}

function getStyleSource(source) {
  return elementContents(stripComments(source), 'style')
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim();
}

function hasCssRule(style) {
  return /[^{}]+\{[^{}]*:[^{};]+;?[^{}]*\}/.test(style);
}

function hasResponsiveLayout(style) {
  return /@(?:media|container)\b|\bclamp\s*\(|\bminmax\s*\(|repeat\s*\(\s*auto-(?:fit|fill)\b|flex-wrap\s*:\s*wrap\b/i.test(style);
}

function asciiDominates(source) {
  const clean = stripComments(source);
  const body = elementContents(clean, 'body').join('\n');
  const preText = elementContents(body, 'pre').map(visibleText).join(' ');
  if (!preText) return false;

  const hasLineArt = /(?:\+[-=]{3,}\+|[┌┐└┘├┤┬┴┼─│]{4,}|\|[^\n|]{2,}\|)/.test(preText);
  return hasLineArt;
}

function bodySkeleton(source) {
  const clean = stripComments(source)
    .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, '')
    .replace(/<(?:style|script)\b[^>]*>[\s\S]*?<\/(?:style|script)\s*>/gi, '');
  return [...clean.matchAll(/<\/?([a-z][\w-]*)\b[^>]*>/gi)]
    .map((match) => `${match[0].startsWith('</') ? '/' : ''}${match[1].toLowerCase()}`)
    .filter((tag) => !['html', '/html', 'body', '/body'].includes(tag))
    .join('>');
}

function layoutFingerprint(source) {
  const layoutProperties = /^(?:display|position|inset|top|right|bottom|left|width|min-width|max-width|height|min-height|max-height|grid(?:-[\w-]+)?|flex(?:-[\w-]+)?|gap|row-gap|column-gap|columns?|order|align(?:-[\w-]+)?|justify(?:-[\w-]+)?|place(?:-[\w-]+)?|float|overflow(?:-[xy])?|transform|aspect-ratio|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?|clip-path)$/i;
  const blocks = [];
  for (const block of getStyleSource(source).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = block[1].replace(/\s+/g, ' ').trim().toLowerCase();
    const declarations = [];
    for (const match of block[2].matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
      const property = match[1].toLowerCase();
      if (!layoutProperties.test(property)) continue;
      declarations.push(`${property}:${match[2].replace(/\s+/g, ' ').trim().toLowerCase()}`);
    }
    if (declarations.length) blocks.push(`${selector}{${declarations.sort().join(';')}}`);
  }
  return blocks.sort().join('|');
}

function layoutDeclarationFingerprint(source) {
  const layoutProperties = /^(?:display|position|inset|top|right|bottom|left|width|min-width|max-width|height|min-height|max-height|grid(?:-[\w-]+)?|flex(?:-[\w-]+)?|gap|row-gap|column-gap|columns?|order|align(?:-[\w-]+)?|justify(?:-[\w-]+)?|place(?:-[\w-]+)?|float|overflow(?:-[xy])?|transform|aspect-ratio|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?|clip-path)$/i;
  const declarations = [];
  for (const match of getStyleSource(source).matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
    const property = match[1].toLowerCase();
    if (!layoutProperties.test(property)) continue;
    declarations.push(`${property}:${match[2].replace(/\s+/g, ' ').trim().toLowerCase()}`);
  }
  return declarations.sort().join('|');
}

function optionDesignSignature(source) {
  return `${bodySkeleton(source)}\n${layoutFingerprint(source)}`;
}

function normalizeIframeSource(value) {
  return value?.replace(/^\.\//, '').trim().toLowerCase() ?? '';
}

function getViewportButtons(source) {
  const clean = stripComments(source);
  return [...clean.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/gi)].map((match) => ({
    opening: `<button${match[1]}>`,
    text: visibleText(match[2]),
  }));
}

function buttonViewport(button) {
  for (const name of ['data-width', 'data-viewport-width', 'data-viewport', 'value']) {
    const value = getAttribute(button.opening, name);
    if (value && /^(?:1440|390)(?:px)?$/i.test(value.trim())) return value.match(/1440|390/)?.[0];
  }
  return button.text.match(/(?:1440|390)(?:\s*px)?/i)?.[0].match(/1440|390/)?.[0] ?? null;
}

function hasOperationalViewportSwitch(source, buttons) {
  const scripts = elementContents(stripComments(source), 'script').join('\n');
  if (!scripts.trim()) return false;

  const usesEvents = /addEventListener\s*\(/.test(scripts)
    || buttons.every((button) => getAttribute(button.opening, 'onclick'));
  const readsViewport = /dataset\s*\.\s*(?:width|viewportWidth|viewport)|getAttribute\s*\(\s*["']data-(?:width|viewport-width|viewport)["']|1440[\s\S]*390|390[\s\S]*1440/i.test(scripts);
  const changesViewport = /style\s*\.\s*width\s*=|style\s*\[\s*["']width["']\s*\]\s*=|style\s*\.\s*setProperty\s*\(|dataset\s*\.\s*(?:width|viewportWidth|viewport)\s*=|classList\s*\.\s*(?:add|toggle|replace)\s*\(/i.test(scripts);
  const targetsPreview = /\b(?:iframe|frames?|previews?)\b/i.test(scripts);

  return usesEvents && readsViewport && changesViewport && targetsPreview;
}

function getContentAnchors(source, file, issues) {
  const clean = stripComments(source);
  const main = elementContents(clean, 'main')[0] ?? '';
  const anchors = new Map();
  const pattern = /<([a-z][\w-]*)\b([^>]*\bdata-content-key\s*=\s*(?:["'][^"']+["']|[^\s>]+)[^>]*)>([\s\S]*?)<\/\1\s*>/gi;

  for (const match of main.matchAll(pattern)) {
    const opening = `<${match[1]}${match[2]}>`;
    const key = getAttribute(opening, 'data-content-key')?.trim();
    const value = visibleText(match[3]);
    if (!key || !/^[a-z0-9][a-z0-9:._/-]*$/i.test(key)) {
      issues.push(`${file}：data-content-key 必须使用稳定的英文/数字键名，例如 profile:name 或 project:my-work`);
      continue;
    }
    if (!value) {
      issues.push(`${file}：data-content-key="${key}" 没有可见文字`);
      continue;
    }
    const existing = anchors.get(key);
    if (existing && existing !== value) {
      issues.push(`${file}：同一个 data-content-key="${key}" 对应了不同文字`);
      continue;
    }
    anchors.set(key, value);
  }

  if (anchors.size < 3) {
    issues.push(`${file}：至少用三个 data-content-key 标记姓名/身份、主张、简介或作品等相同真实内容，才能跨方案核对`);
  }
  return anchors;
}

function getUnclassifiedMainText(source) {
  const clean = stripComments(source)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ');
  let main = elementContents(clean, 'main')[0] ?? '';
  const classifiedElement = /<([a-z][\w-]*)\b(?=[^>]*\bdata-(?:content-key|design-copy)\b)[^>]*>[\s\S]*?<\/\1\s*>/gi;
  for (let pass = 0; pass < 8; pass += 1) {
    const next = main.replace(classifiedElement, ' ');
    if (next === main) break;
    main = next;
  }
  return visibleText(main);
}

function contentAnchorSignature(anchors) {
  return JSON.stringify([...anchors.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

function validateOption(file, source, issues) {
  const style = getStyleSource(source);
  if (!style || !hasCssRule(style)) {
    issues.push(`${file}：<style> 不能为空，且必须包含真实 CSS 规则；终端 ASCII 或无样式草图不算候选方案`);
  }

  const clean = stripComments(source);
  const mains = elementContents(clean, 'main');
  if (mains.length !== 1 || visibleText(mains[0]).length < 20 || !hasTag(mains[0], 'h1')) {
    issues.push(`${file}：必须包含一个有标题和实际内容的 <main>，不能用空壳或文本线框代替页面`);
  }

  if (!hasResponsiveLayout(style)) {
    issues.push(`${file}：缺少响应式布局证据，请使用 @media、@container、clamp()、minmax()、auto-fit/auto-fill 或可换行 flex`);
  }

  if (asciiDominates(source)) {
    issues.push(`${file}：<pre> 或 ASCII 线框占据页面主体，必须改为真实 HTML 布局`);
  }

  const unclassifiedText = getUnclassifiedMainText(source);
  if (unclassifiedText) {
    const excerpt = unclassifiedText.length > 60
      ? `${unclassifiedText.slice(0, 60)}…`
      : unclassifiedText;
    issues.push(`${file}：<main> 中存在未分类可见文字“${excerpt}”。真实事实必须使用 data-content-key；仅导航、方案标签和装饰文字可使用 data-design-copy`);
  }

  return getContentAnchors(source, file, issues);
}

function validateComparison(source, issues) {
  const clean = stripComments(source);
  const iframeTags = openingTags(clean, 'iframe');
  const iframeSources = iframeTags.map((tag) => normalizeIframeSource(getAttribute(tag, 'src')));
  const expected = [...optionFiles].sort();

  if (iframeTags.length !== 3 || [...iframeSources].sort().join('|') !== expected.join('|')) {
    issues.push('index.html：必须恰好包含三个 iframe，并通过真实 src 分别引用 a.html、b.html、c.html');
  }

  const buttons = getViewportButtons(clean);
  const viewports = new Set(buttons.map(buttonViewport).filter(Boolean));
  if (!viewports.has('1440') || !viewports.has('390')) {
    issues.push('index.html：必须提供可点击的 1440px 与 390px 两个视口切换按钮，文字或注释中的数字不算');
  } else if (!hasOperationalViewportSwitch(clean, buttons.filter((button) => buttonViewport(button)))) {
    issues.push('index.html：视口按钮必须绑定事件，并实际更新预览宽度或视口状态');
  }
}

export async function validateDesignOptions(
  directory = path.join(process.cwd(), 'public', 'design-options'),
) {
  const issues = [];
  const sources = new Map();

  for (const file of requiredFiles) {
    const absolutePath = path.join(directory, file);
    let stats;
    try {
      stats = await lstat(absolutePath);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        issues.push(`${file}：文件不存在`);
        continue;
      }
      throw error;
    }

    if (!stats.isFile() || stats.isSymbolicLink()) {
      issues.push(`${file}：必须是普通 HTML 文件`);
      continue;
    }

    const source = await readFile(absolutePath, 'utf8');
    sources.set(file, source);
    const structuralSource = stripComments(source);

    if (!/^\s*<!doctype\s+html\b/i.test(structuralSource)) issues.push(`${file}：文件必须以 <!doctype html> 开始`);
    for (const tag of ['html', 'head', 'body']) {
      if (!hasTag(structuralSource, tag) || !hasClosingTag(structuralSource, tag)) {
        issues.push(`${file}：缺少完整的 <${tag}>…</${tag}>`);
      }
    }
    if (!/<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*>/i.test(structuralSource)) {
      issues.push(`${file}：缺少移动端 viewport meta`);
    }

    const externalResources = findExternalResources(source);
    if (externalResources.length) {
      issues.push(`${file}：禁止加载外部脚本、样式、字体、图片或 iframe（发现 ${externalResources.join('、')}）；普通 <a> 外链可以保留`);
    }
  }

  const optionContentAnchors = new Map();
  for (const file of optionFiles) {
    const source = sources.get(file);
    if (source) optionContentAnchors.set(file, validateOption(file, source, issues));
  }

  const comparison = sources.get('index.html');
  if (comparison) validateComparison(comparison, issues);

  if (optionFiles.every((file) => sources.has(file))) {
    const signatures = optionFiles.map((file) => optionDesignSignature(sources.get(file)));
    const skeletons = optionFiles.map((file) => bodySkeleton(sources.get(file)));
    const declarationSignatures = optionFiles.map((file) => layoutDeclarationFingerprint(sources.get(file)));
    for (let left = 0; left < optionFiles.length; left += 1) {
      for (let right = left + 1; right < optionFiles.length; right += 1) {
        const selectorRenameOnly = skeletons[left] === skeletons[right]
          && declarationSignatures[left] === declarationSignatures[right];
        if (signatures[left] === signatures[right] || selectorRenameOnly) {
          issues.push(`${optionFiles[left]} 与 ${optionFiles[right]}：页面结构和布局规则相同，不能只更换颜色、标题或文案`);
        }
      }
    }
  }

  if (optionFiles.every((file) => optionContentAnchors.has(file))) {
    const contentSignatures = optionFiles.map((file) => contentAnchorSignature(optionContentAnchors.get(file)));
    if (new Set(contentSignatures).size !== 1) {
      issues.push('a.html、b.html、c.html 的 data-content-key 与对应文字必须完全一致；不能通过增删或改写事实制造方案差异');
    }
  }

  if (issues.length) {
    throw new Error([
      '三套设计预览未通过 HTML 验收：',
      ...issues.map((issue) => `- ${issue}`),
      '必须先生成四个可通过本地 HTTP 打开的 HTML 文件；ASCII、Markdown 表格、文本线框图和口头描述都不能替代。',
    ].join('\n'));
  }

  return { directory, files: requiredFiles };
}

async function main() {
  try {
    const result = await validateDesignOptions();
    console.log(`✓ 三套 HTML 设计预览有效：${result.files.join('、')}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  await main();
}
