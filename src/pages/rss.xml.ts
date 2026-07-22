import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { entrySlug, getSiteContent } from '../core/content';
import { getUiText } from '../site/i18n';

export async function GET(context: APIContext) {
  const { profile, articles } = await getSiteContent();
  const ui = getUiText(profile.language);

  return rss({
    title: ui.rssTitle(profile.displayName),
    description: profile.seo.description,
    site: context.site ?? 'https://profile-to-site.invalid',
    items: articles.map((article) => ({
      title: article.data.title,
      description: article.data.summary,
      pubDate: article.data.date,
      link: `/articles/${entrySlug(article)}/`,
    })),
    customData: `<language>${profile.language}</language>`,
  });
}
