import { lstat, readFile, readdir, rename, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { assertRuntime } from './preflight.mjs';
import { validateFinalState } from './validate-final-state.mjs';

const projectRoot = process.cwd();
const require = createRequire(import.meta.url);
const astroPackage = require.resolve('astro/package.json');
const astroCli = path.join(path.dirname(astroPackage), 'bin', 'astro.mjs');

function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const contentDirectory = argument('--content') ?? process.env.PROFILE_TO_SITE_CONTENT_DIR ?? 'content';
const outputDirectory = argument('--out') ?? process.env.PROFILE_TO_SITE_OUT_DIR ?? 'dist';

export function resolveSafeOutputDirectory(directory, root = projectRoot) {
  if (typeof directory !== 'string' || !directory.trim()) {
    throw new Error('输出目录不能为空。');
  }

  const resolvedRoot = path.resolve(root);
  const resolvedDirectory = path.resolve(resolvedRoot, directory);
  const relativeDirectory = path.relative(resolvedRoot, resolvedDirectory);
  const isInsideProject = relativeDirectory
    && !relativeDirectory.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relativeDirectory);
  const isDirectChild = path.dirname(resolvedDirectory) === resolvedRoot;
  const isGeneratedDirectory = /^dist(?:$|[-_.][A-Za-z0-9][A-Za-z0-9._-]*)$/.test(
    path.basename(resolvedDirectory),
  );

  if (!isInsideProject || !isDirectChild || !isGeneratedDirectory) {
    throw new Error(`拒绝清理不安全的输出目录：${directory}。输出目录必须是项目根目录下的直接子目录，且名称为 dist 或以 dist- 开头。`);
  }

  return resolvedDirectory;
}

function run(executable, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: projectRoot,
      env,
      stdio: 'inherit',
    });

    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${executable} ${args.join(' ')} 退出，状态码 ${code ?? 1}`));
    });
  });
}

async function containsVisibleFile(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.isDirectory()) return true;
    if (await containsVisibleFile(path.join(directory, entry.name))) return true;
  }

  return false;
}

async function collectFiles(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(entryPath));
    else files.push(entryPath);
  }
  return files;
}

export async function assertNoSymbolicLinks(directory, label = 'public') {
  let rootStats;
  try {
    rootStats = await lstat(directory);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new Error(`${label} 目录不存在：${directory}`);
    }
    throw error;
  }

  if (rootStats.isSymbolicLink()) {
    throw new Error(`检测到不安全的符号链接：${label}。请复制实际文件，不要把本机目录或文件链接进 ${label}/。`);
  }
  if (!rootStats.isDirectory()) {
    throw new Error(`${label} 必须是普通目录：${directory}`);
  }

  async function walk(currentDirectory) {
    const entries = await readdir(currentDirectory, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(currentDirectory, entry.name);
      const relativePath = path.relative(directory, entryPath).split(path.sep).join('/');
      const displayPath = `${label}/${relativePath}`;
      const stats = await lstat(entryPath);

      // Dirent.isSymbolicLink covers POSIX links and Windows reparse points in the
      // common case. lstat is repeated deliberately so a junction cannot be
      // mistaken for an ordinary directory by platform-specific Dirent behavior.
      if (entry.isSymbolicLink() || stats.isSymbolicLink()) {
        throw new Error(`检测到不安全的符号链接：${displayPath}。请复制实际文件，不要链接本机外部目录或文件。`);
      }
      if (stats.isDirectory()) {
        await walk(entryPath);
      } else if (!stats.isFile()) {
        throw new Error(`检测到不支持的 public 条目：${displayPath}。这里只允许普通文件和目录。`);
      }
    }
  }

  await walk(directory);
}

const textualOutputExtensions = new Set([
  '.css', '.htm', '.html', '.js', '.json', '.mjs', '.svg', '.txt', '.webmanifest', '.xml',
]);

const markupOutputExtensions = new Set(['.htm', '.html', '.svg', '.xml']);
const jsonOutputExtensions = new Set(['.json', '.webmanifest']);
const urlAttributeNames = new Set([
  'action', 'archive', 'background', 'cite', 'data', 'formaction', 'href', 'icon',
  'longdesc', 'manifest', 'poster', 'profile', 'rdf:resource', 'resource', 'src', 'url',
  'usemap', 'xlink:href',
]);
const cssValueAttributeNames = new Set([
  'clip-path', 'fill', 'filter', 'marker-end', 'marker-mid', 'marker-start', 'mask',
  'stroke', 'style',
]);
const jsonResourceFields = new Set([
  'background_image', 'href', 'icon', 'image', 'image_url', 'logo', 'poster', 'src',
  'start_url', 'thumbnail', 'url',
]);
const jsonResourceArrays = new Set(['assets', 'files', 'icons', 'resources', 'screenshots']);
const jsResourceFields = new Set(['href', 'icon', 'image', 'manifest', 'poster', 'src', 'url']);

function isTextualOutput(file) {
  return textualOutputExtensions.has(path.extname(file).toLowerCase());
}

function readQuotedValue(source, start) {
  const quote = source[start];
  if (!['"', "'", '`'].includes(quote)) return undefined;

  let value = '';
  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index];
    if (character === '\\' && index + 1 < source.length) {
      value += source[index + 1];
      index += 1;
      continue;
    }
    if (character === quote) return { value, end: index + 1 };
    value += character;
  }

  return undefined;
}

function collectCssReferences(source, references) {
  const isIdentifierCharacter = (character) => character !== undefined && /[-_a-z0-9]/i.test(character);

  for (let index = 0; index < source.length;) {
    if (source[index] === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }

    if (source[index] === '"' || source[index] === "'") {
      index = readQuotedValue(source, index)?.end ?? source.length;
      continue;
    }

    if (source[index] === '@' && source.slice(index, index + 7).toLowerCase() === '@import') {
      let cursor = index + 7;
      while (/\s/.test(source[cursor] ?? '')) cursor += 1;
      if (source[cursor] === '"' || source[cursor] === "'") {
        const imported = readQuotedValue(source, cursor);
        if (imported) {
          references.add(imported.value);
          index = imported.end;
          continue;
        }
      }
    }

    if (
      source.slice(index, index + 3).toLowerCase() === 'url'
      && !isIdentifierCharacter(source[index - 1])
      && !isIdentifierCharacter(source[index + 3])
    ) {
      let cursor = index + 3;
      while (/\s/.test(source[cursor] ?? '')) cursor += 1;
      if (source[cursor] === '(') {
        cursor += 1;
        while (/\s/.test(source[cursor] ?? '')) cursor += 1;
        if (source[cursor] === '"' || source[cursor] === "'") {
          const referenced = readQuotedValue(source, cursor);
          if (referenced) {
            references.add(referenced.value);
            index = referenced.end;
            continue;
          }
        } else {
          const end = source.indexOf(')', cursor);
          if (end >= 0) {
            references.add(source.slice(cursor, end).trim());
            index = end + 1;
            continue;
          }
        }
      }
    }

    index += 1;
  }
}

function collectSrcsetReferences(value, references) {
  let index = 0;
  while (index < value.length) {
    while (index < value.length && /[\s,]/.test(value[index])) index += 1;
    const start = index;
    const isDataUrl = value.slice(start, start + 5).toLowerCase() === 'data:';
    while (
      index < value.length
      && !/\s/.test(value[index])
      && (isDataUrl || value[index] !== ',')
    ) index += 1;

    // The srcset grammar permits commas inside data: URLs. Consume the complete
    // data URL token, while ordinary URL candidates may end directly at a comma.
    const candidate = value.slice(start, index);
    if (candidate && !isDataUrl) references.add(candidate);

    let parentheses = 0;
    while (index < value.length) {
      if (value[index] === '(') parentheses += 1;
      else if (value[index] === ')' && parentheses > 0) parentheses -= 1;
      else if (value[index] === ',' && parentheses === 0) {
        index += 1;
        break;
      }
      index += 1;
    }
  }
}

function parseMarkupAttributes(source) {
  const attributes = new Map();
  const pattern = /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of source.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}

function collectTagReferences(tagSource, references) {
  const tagName = /^<\s*([\w:-]+)/.exec(tagSource)?.[1]?.toLowerCase();
  const attributes = parseMarkupAttributes(tagSource);

  for (const [name, value] of attributes) {
    if (urlAttributeNames.has(name)) references.add(value);
    else if (name === 'srcset' || name === 'imagesrcset') collectSrcsetReferences(value, references);
    else if (name === 'ping') {
      for (const url of value.trim().split(/\s+/)) references.add(url);
    } else if (cssValueAttributeNames.has(name)) {
      collectCssReferences(value, references);
    }
  }

  if (tagName === 'meta') {
    const metadataName = attributes.get('property') ?? attributes.get('name') ?? attributes.get('itemprop');
    if (metadataName && /(?:image|icon|logo|thumbnail)/i.test(metadataName)) {
      references.add(attributes.get('content') ?? '');
    }
  }
}

function collectJsonReferences(source, references) {
  let root;
  try {
    root = JSON.parse(source);
  } catch {
    return;
  }

  const visit = (value, fieldName) => {
    if (typeof value === 'string') {
      if (jsonResourceFields.has(fieldName) || jsonResourceArrays.has(fieldName)) {
        references.add(value);
      } else if (fieldName === 'srcset') {
        collectSrcsetReferences(value, references);
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const child of value) visit(child, fieldName);
      return;
    }
    if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) visit(child, name.toLowerCase());
    }
  };

  visit(root, '');
}

function collectJavaScriptReferences(source, references) {
  // split('') preserves UTF-16 indexes used by source[index]; spreading would
  // collapse astral characters and misalign every following string token.
  const sanitized = source.split('');
  const strings = [];

  for (let index = 0; index < source.length;) {
    if (source[index] === '/' && source[index + 1] === '/') {
      let end = source.indexOf('\n', index + 2);
      if (end < 0) end = source.length;
      for (let cursor = index; cursor < end; cursor += 1) sanitized[cursor] = ' ';
      index = end;
      continue;
    }
    if (source[index] === '/' && source[index + 1] === '*') {
      const commentEnd = source.indexOf('*/', index + 2);
      const end = commentEnd < 0 ? source.length : commentEnd + 2;
      for (let cursor = index; cursor < end; cursor += 1) {
        if (sanitized[cursor] !== '\n') sanitized[cursor] = ' ';
      }
      index = end;
      continue;
    }
    if (source[index] === '"' || source[index] === "'" || source[index] === '`') {
      const quoted = readQuotedValue(source, index);
      const end = quoted?.end ?? source.length;
      if (quoted) strings.push({ start: index, end, value: quoted.value, quote: source[index] });
      for (let cursor = index; cursor < end; cursor += 1) {
        if (sanitized[cursor] !== '\n') sanitized[cursor] = ' ';
      }
      index = end;
      continue;
    }
    index += 1;
  }

  const structure = sanitized.join('');
  for (let index = 0; index < strings.length; index += 1) {
    const token = strings[index];
    if (token.quote === '`' && token.value.includes('${')) continue;
    const before = structure.slice(Math.max(0, token.start - 180), token.start);
    const isUrlArgument = /(?:\b(?:fetch|import|importScripts|Worker|SharedWorker|Audio)|\bnew\s+URL)\s*\(\s*$/i.test(before);
    const isModuleSpecifier = /\b(?:from|import|export)\s*$/i.test(before);
    const resourceFieldPattern = [...jsResourceFields].join('|');
    const isResourceAssignment = new RegExp(
      `(?:\\.\\s*(?:${resourceFieldPattern})\\s*=|\\b(?:${resourceFieldPattern})\\s*:)\\s*$`,
      'i',
    ).test(before);

    if (isUrlArgument || isModuleSpecifier || isResourceAssignment) references.add(token.value);
    if (token.quote === '`' && /\b(?:css|String\.raw)\s*$/i.test(before)) {
      collectCssReferences(token.value, references);
    }

    const next = strings[index + 1];
    if (!next || !jsResourceFields.has(token.value.toLowerCase())) continue;
    const between = structure.slice(token.end, next.start);
    const isSetAttribute = /\.setAttribute(?:NS)?\s*\(\s*$/i.test(before) && /^\s*,\s*$/.test(between);
    const isQuotedResourceKey = /^\s*:\s*$/.test(between);
    if (isSetAttribute || isQuotedResourceKey) references.add(next.value);
  }
}

function collectMarkupReferences(source, references) {
  let markup = source.replace(/<!--([\s\S]*?)-->|<!\[CDATA\[([\s\S]*?)\]\]>/g, ' ');
  markup = markup.replace(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (_whole, tag, attributes, body) => {
    collectTagReferences(`<${tag}${attributes}>`, references);
    if (tag.toLowerCase() === 'style') {
      collectCssReferences(body, references);
    } else {
      const type = parseMarkupAttributes(attributes).get('type')?.toLowerCase() ?? '';
      if (type.includes('json')) collectJsonReferences(body, references);
      else collectJavaScriptReferences(body, references);
    }
    return ' ';
  });

  for (const match of markup.matchAll(/<[a-z][^<>]*>/gi)) {
    collectTagReferences(match[0], references);
  }
}

function extractUrlReferences(source, file) {
  const references = new Set();
  const extension = path.extname(file).toLowerCase();
  if (markupOutputExtensions.has(extension)) collectMarkupReferences(source, references);
  else if (extension === '.css') collectCssReferences(source, references);
  else if (extension === '.js' || extension === '.mjs') collectJavaScriptReferences(source, references);
  else if (jsonOutputExtensions.has(extension)) collectJsonReferences(source, references);
  return references;
}

function resolveOutputReference(reference, sourceFile, outputRoot) {
  const value = reference.trim().replace(/&amp;/gi, '&');
  if (!value || value.startsWith('#')) return undefined;

  let url;
  try {
    const sourcePath = path.relative(outputRoot, sourceFile).split(path.sep).join('/');
    url = new URL(value, `https://profile-to-site.local/${sourcePath}`);
  } catch {
    return undefined;
  }
  if (!['http:', 'https:'].includes(url.protocol)) return undefined;

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return undefined;
  }

  const resolvedRoot = path.resolve(outputRoot);
  const resolvedReference = path.resolve(resolvedRoot, `.${pathname}`);
  const relativeReference = path.relative(resolvedRoot, resolvedReference);
  if (
    !relativeReference
    || relativeReference.startsWith(`..${path.sep}`)
    || path.isAbsolute(relativeReference)
  ) return undefined;
  return resolvedReference;
}

export async function removeUnreferencedPublicAssets(outputRoot) {
  const publicDirectory = path.join(projectRoot, 'public');
  const publicFiles = await collectFiles(publicDirectory);
  const outputFiles = await collectFiles(outputRoot);
  const outputFileSet = new Set(outputFiles.map((file) => path.resolve(file)));
  const publicAssets = publicFiles
    .map((file) => path.join(outputRoot, path.relative(publicDirectory, file)))
    .filter((file) => outputFileSet.has(path.resolve(file)));
  if (!publicAssets.length) return;

  const publicAssetSet = new Set(publicAssets.map((file) => path.resolve(file)));
  const sourceFiles = outputFiles
    .filter((file) => !publicAssetSet.has(path.resolve(file)) && isTextualOutput(file));
  const referencedAssets = new Set();

  // Start with references from Astro's generated pages, scripts and styles. Then
  // follow URL-context references from retained public text assets (for example
  // an SVG using /images/texture.png or a webmanifest declaring an icon). Ordinary
  // prose and code samples that merely mention a path are intentionally ignored.
  // Only files copied from public/ are deletion candidates; generated _astro assets
  // are untouched.
  const pendingSources = [...sourceFiles];
  const scannedSources = new Set();
  while (pendingSources.length) {
    const sourceFile = pendingSources.pop();
    const resolvedSource = path.resolve(sourceFile);
    if (scannedSources.has(resolvedSource)) continue;
    scannedSources.add(resolvedSource);

    const source = await readFile(sourceFile, 'utf8');
    for (const reference of extractUrlReferences(source, sourceFile)) {
      const resolvedReference = resolveOutputReference(reference, sourceFile, outputRoot);
      if (!resolvedReference || !publicAssetSet.has(resolvedReference) || referencedAssets.has(resolvedReference)) {
        continue;
      }
      referencedAssets.add(resolvedReference);
      if (isTextualOutput(resolvedReference)) pendingSources.push(resolvedReference);
    }
  }

  await Promise.all(publicAssets
    .filter((file) => !referencedAssets.has(file))
    .map((file) => rm(file, { force: true })));
}

export async function getEmptyCollectionLabels(contentRoot) {
  const emptyCollections = [];
  for (const [directory, label] of [['projects', '项目'], ['articles', '文章']]) {
    const files = await collectFiles(path.join(contentRoot, directory));
    const markdownFiles = files.filter((file) => /\.mdx?$/i.test(file));
    if (!markdownFiles.length) emptyCollections.push(label);
  }

  return emptyCollections;
}

export async function explainEmptyCollections(contentRoot) {
  const emptyCollections = await getEmptyCollectionLabels(contentRoot);
  if (emptyCollections.length) {
    console.info(`提示：${emptyCollections.join('和')} collection 为空是本项目支持的场景。Astro 随后若提示 “does not exist or is empty” 可忽略，请以最终构建状态为准。`);
  }
}

async function assertCorePublicAssets() {
  for (const relativePath of ['favicon.svg', 'images/og-default.svg']) {
    const absolutePath = path.join(projectRoot, 'public', relativePath);
    try {
      const stats = await lstat(absolutePath);
      if (!stats.isFile() || stats.isSymbolicLink()) throw new Error('不是普通文件');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`缺少或无法使用核心素材 public/${relativePath}：${reason}`);
    }
  }
}

export async function buildSite({
  content = contentDirectory,
  output = outputDirectory,
} = {}) {
  assertRuntime();
  const resolvedOutputDirectory = resolveSafeOutputDirectory(output);
  const stagingOutputDirectory = resolveSafeOutputDirectory(
    `${path.basename(resolvedOutputDirectory)}.tmp`,
  );

  try {
    // Remove any previous result first, then build in a sibling staging directory.
    // The final rename is atomic on the same filesystem, so an interrupted build
    // leaves dist/ absent instead of exposing a half-written website.
    await rm(resolvedOutputDirectory, { recursive: true, force: true });
    await rm(stagingOutputDirectory, { recursive: true, force: true });

    // Keep this gate inside buildSite rather than only in an npm lifecycle hook:
    // direct script calls and every fixture build must reject the stage-2
    // placeholder before Astro can emit a site.
    await validateFinalState(content, projectRoot);

    // Vite copies public/ before our post-build asset pruning. Reject links up
    // front so a linked directory can never smuggle unrelated local files into
    // the static output and evade the public-file inventory.
    await assertNoSymbolicLinks(path.join(projectRoot, 'public'));

    const designOptionsDirectory = path.join(projectRoot, 'public', 'design-options');
    if (await containsVisibleFile(designOptionsDirectory)) {
      throw new Error('检测到 public/design-options/ 中仍有临时设计预览。请先让用户选定方案并删除这些预览文件，再生成正式网站。');
    }
    // A test or an interrupted design pass may leave the temporary directory
    // empty. Astro copies empty public directories too, so remove it before the
    // build to keep the final dist contract unambiguous.
    await rm(designOptionsDirectory, { recursive: true, force: true });

    await assertCorePublicAssets();

    await run(process.execPath, [
      '--import',
      'tsx',
      'scripts/validate-content.ts',
      '--content',
      content,
    ]);

    await explainEmptyCollections(path.resolve(projectRoot, content));

    // Astro persists its Content Layer store between builds. When the same code is
    // built against a different content directory, stale entries can otherwise
    // survive (especially an intentionally empty optional collection).
    await rm(path.join(projectRoot, 'node_modules', '.astro', 'data-store.json'), { force: true });

    await run(process.execPath, [astroCli, 'build'], {
      ...process.env,
      PROFILE_TO_SITE_CONTENT_DIR: content,
      PROFILE_TO_SITE_OUT_DIR: stagingOutputDirectory,
    });

    // public/ is copied wholesale by Astro. Keep only public assets that the
    // generated site actually references so one person's private fixtures or
    // attachments do not leak into another person's dist/.
    await removeUnreferencedPublicAssets(stagingOutputDirectory);
    await rename(stagingOutputDirectory, resolvedOutputDirectory);
  } catch (error) {
    try {
      await rm(resolvedOutputDirectory, { recursive: true, force: true });
      await rm(stagingOutputDirectory, { recursive: true, force: true });
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        `构建失败，而且无法清理输出目录 ${resolvedOutputDirectory} 及其临时目录`,
      );
    }

    throw error;
  }
}

async function main() {
  try {
    await buildSite();
  } catch (error) {
    console.error(`构建失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : undefined;
if (invokedPath === import.meta.url) {
  await main();
}
