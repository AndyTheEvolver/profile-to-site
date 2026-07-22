import { z } from 'zod';

const nonEmpty = (label: string) => z.string().trim().min(1, `${label}不能为空`);
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, '必须是六位十六进制颜色，例如 #171512');
const languageTag = z.string()
  .trim()
  .regex(/^(?:zh|en)(?:-[A-Za-z0-9]{2,8})*$/i, '当前只支持中文或英文单语，例如 zh-CN 或 en');
const httpsUrl = z.url('必须是完整 URL').refine(
  (value) => new URL(value).protocol === 'https:',
  '必须使用 https:// 网页地址',
);
const publicAsset = z.string()
  .regex(/^\/[\w./-]+$/, '必须是以 / 开头的 public 素材路径')
  .refine((value) => !value.split('/').includes('..'), '素材路径不能包含 ..');

export const linkSchema = z.strictObject({
  label: nonEmpty('链接名称'),
  url: httpsUrl,
});

export const profileSchema = z.strictObject({
  name: nonEmpty('name'),
  displayName: nonEmpty('displayName'),
  role: nonEmpty('role'),
  tagline: nonEmpty('tagline'),
  intro: nonEmpty('intro'),
  bio: z.array(nonEmpty('bio 段落')).min(1, '至少需要一段 bio'),
  avatar: publicAsset.optional(),
  email: z.email('必须是有效邮箱').optional(),
  language: languageTag.default('zh-CN'),
  location: z.string().trim().min(1).optional(),
  availability: z.string().trim().min(1).optional(),
  skills: z.array(nonEmpty('技能')).default([]),
  socials: z.array(linkSchema).default([]),
  highlights: z.array(z.strictObject({
    value: nonEmpty('亮点内容'),
    label: nonEmpty('亮点标签'),
  })).max(4, '首页亮点最多四项').default([]),
  notice: z.string().trim().min(1).optional(),
  seo: z.strictObject({
    title: nonEmpty('SEO 标题'),
    description: z.string().trim().min(20, 'SEO 描述至少需要 20 个字符').max(180, 'SEO 描述不能超过 180 个字符'),
  }),
});

export const designSchema = z.strictObject({
  direction: nonEmpty('设计方向'),
  tone: nonEmpty('设计语气'),
  colorScheme: z.enum(['light', 'dark']),
  density: z.enum(['compact', 'comfortable', 'spacious']),
  motion: z.enum(['none', 'subtle', 'expressive']),
  heroLayout: z.enum(['stacked', 'split', 'editorial']),
  projectLayout: z.enum(['grid', 'list', 'featured']),
  palette: z.strictObject({
    background: hexColor,
    surface: hexColor,
    text: hexColor,
    muted: hexColor,
    accent: hexColor,
    line: hexColor,
  }),
  principles: z.array(nonEmpty('设计原则')).min(1, '至少需要一条设计原则').max(6, '设计原则最多六条'),
});

export const projectSchema = z.strictObject({
  title: nonEmpty('项目标题'),
  summary: z.string().trim().min(20, '项目摘要至少需要 20 个字符').max(180, '项目摘要不能超过 180 个字符'),
  date: z.coerce.date(),
  order: z.number().int().min(0).optional(),
  status: z.enum(['shipped', 'in-progress', 'archived']),
  featured: z.boolean().default(false),
  tags: z.array(nonEmpty('项目标签')).min(1, '至少需要一个项目标签'),
  cover: publicAsset.optional(),
  links: z.array(linkSchema).default([]),
});

export const articleSchema = z.strictObject({
  title: nonEmpty('文章标题'),
  summary: z.string().trim().min(20, '文章摘要至少需要 20 个字符').max(180, '文章摘要不能超过 180 个字符'),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  tags: z.array(nonEmpty('文章标签')).default([]),
  cover: publicAsset.optional(),
  draft: z.boolean().default(false),
});

export type Profile = z.infer<typeof profileSchema>;
export type Design = z.infer<typeof designSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Article = z.infer<typeof articleSchema>;
