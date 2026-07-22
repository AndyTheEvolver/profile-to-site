import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { articleSchema, designSchema, profileSchema, projectSchema } from './core/schema';

const contentDirectory = process.env.PROFILE_TO_SITE_CONTENT_DIR ?? './content';

const profile = defineCollection({
  loader: glob({ base: contentDirectory, pattern: 'profile.yaml' }),
  schema: profileSchema,
});

const design = defineCollection({
  loader: glob({ base: contentDirectory, pattern: 'design.yaml' }),
  schema: designSchema,
});

const projects = defineCollection({
  loader: glob({ base: `${contentDirectory}/projects`, pattern: '**/*.md' }),
  schema: projectSchema,
});

const articles = defineCollection({
  loader: glob({ base: `${contentDirectory}/articles`, pattern: '**/*.md' }),
  schema: articleSchema,
});

export const collections = { profile, design, projects, articles };
