import { access, lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { parse } from 'yaml';
import type { ZodType } from 'zod';
import { articleSchema, designSchema, profileSchema, projectSchema } from '../src/core/schema';

export interface ContentIssue {
  file: string;
  field?: string;
  message: string;
}

export class ContentValidationError extends Error {
  issues: ContentIssue[];

  constructor(contentDirectory: string, issues: ContentIssue[]) {
    const formatted = issues
      .map((issue) => `  - ${issue.file}${issue.field ? `.${issue.field}` : ''}: ${issue.message}`)
      .join('\n');
    super(`内容校验失败：${contentDirectory}\n${formatted}`);
    this.name = 'ContentValidationError';
    this.issues = issues;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function listMarkdownFiles(directory: string): Promise<string[]> {
  if (!(await fileExists(directory))) return [];

  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listMarkdownFiles(entryPath);
    return /\.mdx?$/i.test(entry.name) ? [entryPath] : [];
  }));

  return nested.flat().sort();
}

function collectSchemaIssues<T>(
  schema: ZodType<T>,
  value: unknown,
  file: string,
  issues: ContentIssue[],
): T | undefined {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  for (const issue of result.error.issues) {
    let message = issue.message;
    if (issue.code === 'invalid_type') {
      message = issue.message.includes('received undefined')
        ? '缺少必填字段'
        : `字段类型不正确，应为 ${issue.expected}`;
    } else if (issue.code === 'unrecognized_keys') {
      message = `存在未定义字段：${issue.keys.join('、')}；请检查字段拼写`;
    } else if (issue.code === 'invalid_value') {
      message = `值不在允许范围内：${issue.values.join('、')}`;
    }
    issues.push({
      file,
      field: issue.path.join('.') || undefined,
      message,
    });
  }

  return undefined;
}

async function readYamlFile<T>(
  absolutePath: string,
  relativePath: string,
  schema: ZodType<T>,
  issues: ContentIssue[],
): Promise<T | undefined> {
  if (!(await fileExists(absolutePath))) {
    issues.push({ file: relativePath, message: '文件不存在' });
    return undefined;
  }

  try {
    const source = await readFile(absolutePath, 'utf8');
    return collectSchemaIssues(schema, parse(source), relativePath, issues);
  } catch (error) {
    issues.push({
      file: relativePath,
      message: `无法读取 YAML：${error instanceof Error ? error.message : String(error)}`,
    });
    return undefined;
  }
}

function markdownSlug(filePath: string, baseDirectory: string): string {
  return path.relative(baseDirectory, filePath).replace(/\\/g, '/').replace(/\.mdx?$/i, '');
}

function dateOnlyIssue(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return '必须使用 YYYY-MM-DD 格式的纯日期，例如 2026-04-12';
  }

  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    return `日期不存在：${value}`;
  }

  return undefined;
}

async function validateMarkdownCollection<T extends { cover?: string }>(
  collectionDirectory: string,
  contentDirectory: string,
  schema: ZodType<T>,
  issues: ContentIssue[],
  required: boolean,
  dateFields: string[] = [],
): Promise<Array<{ file: string; data: T; slug: string }>> {
  const files = await listMarkdownFiles(collectionDirectory);
  const collectionName = path.relative(contentDirectory, collectionDirectory).replace(/\\/g, '/');

  if (required && files.length === 0) {
    issues.push({ file: `${collectionName}/`, message: '至少需要一个 Markdown 文件' });
  }

  const entries: Array<{ file: string; data: T; slug: string }> = [];

  for (const filePath of files) {
    const relativeFile = path.relative(contentDirectory, filePath).replace(/\\/g, '/');
    try {
      const source = await readFile(filePath, 'utf8');
      const parsed = matter(source);
      const rawData = parse(parsed.matter) as Record<string, unknown> | null;
      for (const field of dateFields) {
        if (rawData?.[field] === undefined) continue;
        const message = dateOnlyIssue(rawData[field]);
        if (message) issues.push({ file: relativeFile, field, message });
      }
      const data = collectSchemaIssues(schema, parsed.data, relativeFile, issues);
      if (!parsed.content.trim()) {
        issues.push({ file: relativeFile, field: 'body', message: 'Markdown 正文不能为空' });
      }
      if (data) entries.push({ file: relativeFile, data, slug: markdownSlug(filePath, collectionDirectory) });
    } catch (error) {
      issues.push({
        file: relativeFile,
        message: `无法读取 Markdown：${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  const seenSlugs = new Map<string, string>();
  for (const entry of entries) {
    const normalizedSlug = entry.slug.toLocaleLowerCase();
    const existing = seenSlugs.get(normalizedSlug);
    if (existing) {
      issues.push({ file: entry.file, message: `URL slug 与 ${existing} 重复` });
    } else {
      seenSlugs.set(normalizedSlug, entry.file);
    }
  }

  return entries;
}

export async function validateAsset(
  asset: string | undefined,
  sourceFile: string,
  field: string,
  projectRoot: string,
  issues: ContentIssue[],
) {
  if (!asset) return;
  if (!/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(asset)) {
    issues.push({ file: sourceFile, field, message: '图片素材必须使用 avif、gif、jpg、jpeg、png、svg 或 webp 格式' });
    return;
  }
  const publicRoot = path.resolve(projectRoot, 'public');
  const absoluteAsset = path.resolve(publicRoot, asset.slice(1));
  if (!absoluteAsset.startsWith(`${publicRoot}${path.sep}`)) {
    issues.push({ file: sourceFile, field, message: '素材路径超出了 public 目录' });
    return;
  }
  if (!(await fileExists(absoluteAsset))) {
    issues.push({ file: sourceFile, field, message: `找不到素材 ${asset}` });
    return;
  }

  const stats = await lstat(absoluteAsset);
  if (stats.isSymbolicLink()) {
    issues.push({ file: sourceFile, field, message: `素材不能是符号链接：${asset}` });
  } else if (!stats.isFile()) {
    issues.push({ file: sourceFile, field, message: `素材必须是普通文件：${asset}` });
  }
}

export async function validateContent(
  contentDirectoryInput: string,
  projectRootInput = process.cwd(),
): Promise<{ projects: number; articles: number }> {
  const projectRoot = path.resolve(projectRootInput);
  const contentDirectory = path.resolve(projectRoot, contentDirectoryInput);
  const issues: ContentIssue[] = [];

  const profile = await readYamlFile(
    path.join(contentDirectory, 'profile.yaml'),
    'profile.yaml',
    profileSchema,
    issues,
  );

  let avatarToValidate = profile?.avatar;
  if (!avatarToValidate) {
    try {
      const rawProfile = parse(await readFile(path.join(contentDirectory, 'profile.yaml'), 'utf8')) as { avatar?: unknown };
      if (typeof rawProfile?.avatar === 'string') avatarToValidate = rawProfile.avatar;
    } catch {
      // The primary YAML reader already reports missing files and syntax errors.
    }
  }
  await readYamlFile(
    path.join(contentDirectory, 'design.yaml'),
    'design.yaml',
    designSchema,
    issues,
  );

  const projects = await validateMarkdownCollection(
    path.join(contentDirectory, 'projects'),
    contentDirectory,
    projectSchema,
    issues,
    false,
    ['date'],
  );
  const articles = await validateMarkdownCollection(
    path.join(contentDirectory, 'articles'),
    contentDirectory,
    articleSchema,
    issues,
    false,
    ['date', 'updated'],
  );

  await validateAsset(avatarToValidate, 'profile.yaml', 'avatar', projectRoot, issues);
  await Promise.all(projects.map((entry) => validateAsset(entry.data.cover, entry.file, 'cover', projectRoot, issues)));
  await Promise.all(articles.map((entry) => validateAsset(entry.data.cover, entry.file, 'cover', projectRoot, issues)));

  if (issues.length > 0) throw new ContentValidationError(contentDirectoryInput, issues);
  const publishedArticles = articles.filter((entry) => !entry.data.draft);
  return { projects: projects.length, articles: publishedArticles.length };
}

function contentArgument(): string {
  const index = process.argv.indexOf('--content');
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : 'content';
}

const isDirectExecution = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
  : false;

if (isDirectExecution) {
  const contentDirectory = contentArgument();
  try {
    const result = await validateContent(contentDirectory);
    console.log(`✓ 内容有效：${contentDirectory}（${result.projects} 个项目，${result.articles} 篇文章）`);
  } catch (error) {
    const isBlankStarter = contentDirectory === 'content'
      && error instanceof ContentValidationError
      && ['profile.yaml', 'design.yaml'].every((file) => (
        error.issues.some((issue) => issue.file === file && issue.message === '文件不存在')
      ));
    if (isBlankStarter) {
      console.error([
        '当前仓库还是未初始化的空白模板，没有个人资料或最终设计。',
        '请在编程 Agent 中打开 prompts/00-start.md，并让 Agent 严格按其中流程开始采访。',
        '如果你只是想确认刚克隆的模板本身完好，请运行 npm run check:template。',
      ].join('\n'));
    } else {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = 1;
  }
}
