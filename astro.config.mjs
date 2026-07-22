import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { loadEnv } from 'vite';

function markdownFiles(directory) {
  try {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return markdownFiles(entryPath);
      return /\.mdx?$/i.test(entry.name) ? [entryPath] : [];
    });
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return [];
    throw error;
  }
}

const fileEnv = loadEnv(process.env.NODE_ENV ?? 'development', process.cwd(), '');
const site = process.env.SITE_URL
  ?? fileEnv.SITE_URL
  ?? 'https://profile-to-site.invalid';
const contentDirectory = path.resolve(
  process.cwd(),
  process.env.PROFILE_TO_SITE_CONTENT_DIR ?? 'content',
);
const hasProjects = markdownFiles(path.join(contentDirectory, 'projects')).length > 0;
const hasArticles = markdownFiles(path.join(contentDirectory, 'articles')).some((file) => {
  return matter(readFileSync(file, 'utf8')).data.draft !== true;
});

export default defineConfig({
  site,
  output: 'static',
  outDir: process.env.PROFILE_TO_SITE_OUT_DIR ?? 'dist',
  integrations: [sitemap({
    filter(page) {
      const pathname = new URL(page).pathname;
      if (!hasProjects && pathname.startsWith('/projects/')) return false;
      if (!hasArticles && pathname.startsWith('/articles/')) return false;
      return true;
    },
  })],
});
