function requireSingleEntry<T>(entries: T[], label: string): T {
  if (entries.length !== 1) {
    throw new Error(`${label} 必须且只能有一个文件，当前找到 ${entries.length} 个。`);
  }

  return entries[0];
}

export function entrySlug(entry: { id: string }): string {
  return entry.id.replace(/\.(md|mdx|yaml|yml)$/i, '');
}

export function formatDate(date: Date, language = 'zh-CN'): string {
  const supportedLanguage = language.toLowerCase().startsWith('en') ? 'en' : 'zh-CN';

  return new Intl.DateTimeFormat(supportedLanguage, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export async function getSiteContent() {
  const { getCollection } = await import('astro:content');
  const [profileEntries, designEntries, projectEntries, articleEntries] = await Promise.all([
    getCollection('profile'),
    getCollection('design'),
    getCollection('projects'),
    getCollection('articles'),
  ]);

  const profile = requireSingleEntry(profileEntries, 'profile.yaml').data;
  const design = requireSingleEntry(designEntries, 'design.yaml').data;

  const projects = projectEntries.sort((a, b) => {
    const orderDifference = (a.data.order ?? Number.MAX_SAFE_INTEGER) - (b.data.order ?? Number.MAX_SAFE_INTEGER);
    return orderDifference || b.data.date.getTime() - a.data.date.getTime();
  });

  const articles = articleEntries
    .filter((entry) => !entry.data.draft)
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());

  return { profile, design, projects, articles };
}
