export type UiLocale = 'zh' | 'en';

export function getUiLocale(language = 'zh-CN'): UiLocale {
  return language.toLowerCase().startsWith('en') ? 'en' : 'zh';
}

const uiText = {
  zh: {
    skipToContent: '跳到主要内容',
    rssTitle: (displayName: string) => `${displayName}的文章`,
    navigation: {
      home: '首页',
      projects: '项目',
      articles: '文章',
      about: '关于',
      ariaLabel: '主导航',
      homeAriaLabel: (displayName: string) => `${displayName}的首页`,
    },
    hero: {
      viewProjects: '查看项目',
      readArticles: '阅读文章',
      learnMore: '了解更多',
      contact: '联系我',
      avatarAlt: (displayName: string) => `${displayName}的头像`,
    },
    home: {
      selectedWorkEyebrow: 'Selected work',
      selectedWorkTitle: '项目案例',
      viewAllProjects: '查看全部',
      latestWritingEyebrow: 'Notes',
      latestWritingTitle: '最近写作',
      viewAllArticles: '全部文章',
      aboutEyebrow: 'About',
      aboutTitle: (displayName: string) => `关于 ${displayName}`,
      learnMore: '了解更多',
      contactEyebrow: 'Contact',
      contactTitle: '如果你想继续交流，可以通过这些公开方式找到我。',
      emailMe: '写邮件给我',
    },
    about: {
      pageTitle: '关于',
      eyebrow: (displayName: string) => `About ${displayName}`,
      avatarAlt: (displayName: string) => `${displayName}的头像`,
      location: '所在地区',
      availability: '当前状态',
      contact: '联系方式',
      skills: '关注领域',
    },
    projects: {
      pageTitle: '项目',
      pageDescription: '项目案例、创作过程与成果。',
      eyebrow: 'Selected work',
      headline: '项目不是清单，而是选择的证据。',
      introduction: '这里记录每个项目的背景、判断、过程和结果。',
      allAriaLabel: '全部项目',
      emptyEyebrow: 'No projects yet',
      emptyTitle: '项目还在准备中。',
      emptyDescription: '没有项目文件也不会影响个人介绍和文章内容。',
      viewAriaLabel: (title: string) => `查看项目：${title}`,
      tagsAriaLabel: '项目标签',
      back: '← 返回项目',
      date: '时间',
      areas: '领域',
      linksAriaLabel: '项目链接',
    },
    articles: {
      pageTitle: '文章',
      pageDescription: '关于创作、工具和工作方式的文章。',
      eyebrow: 'Writing',
      headline: '正在形成的想法，也值得被记录。',
      introduction: '关于创作过程、工作方法和持续学习的笔记。',
      allAriaLabel: '全部文章',
      emptyEyebrow: 'Coming soon',
      emptyTitle: '文章还在路上。',
      emptyDescription: '这个目录可以保持为空，网站其余部分仍会正常工作。',
      readMore: '阅读全文',
      back: '← 返回文章',
    },
    socialLinksAriaLabel: '社交媒体',
    notFound: {
      pageTitle: '页面未找到',
      pageDescription: '这个页面不存在或已经移动。',
      headline: '这里没有内容。',
      explanation: '它可能已经移动，或者从来没有存在过。',
      backHome: '返回首页',
    },
  },
  en: {
    skipToContent: 'Skip to main content',
    rssTitle: (displayName: string) => `${displayName}'s Articles`,
    navigation: {
      home: 'Home',
      projects: 'Projects',
      articles: 'Articles',
      about: 'About',
      ariaLabel: 'Primary navigation',
      homeAriaLabel: (displayName: string) => `${displayName}'s homepage`,
    },
    hero: {
      viewProjects: 'View projects',
      readArticles: 'Read articles',
      learnMore: 'Learn more',
      contact: 'Contact me',
      avatarAlt: (displayName: string) => `Portrait of ${displayName}`,
    },
    home: {
      selectedWorkEyebrow: 'Selected work',
      selectedWorkTitle: 'Featured projects',
      viewAllProjects: 'View all projects',
      latestWritingEyebrow: 'Notes',
      latestWritingTitle: 'Latest writing',
      viewAllArticles: 'View all articles',
      aboutEyebrow: 'About',
      aboutTitle: (displayName: string) => `About ${displayName}`,
      learnMore: 'Learn more',
      contactEyebrow: 'Contact',
      contactTitle: 'If you would like to continue the conversation, you can reach me through these public channels.',
      emailMe: 'Email me',
    },
    about: {
      pageTitle: 'About',
      eyebrow: (displayName: string) => `About ${displayName}`,
      avatarAlt: (displayName: string) => `Portrait of ${displayName}`,
      location: 'Location',
      availability: 'Availability',
      contact: 'Contact',
      skills: 'Areas of focus',
    },
    projects: {
      pageTitle: 'Projects',
      pageDescription: 'Selected projects, creative process, and outcomes.',
      eyebrow: 'Selected work',
      headline: 'Projects are evidence of choices, not just a list.',
      introduction: 'Each case study records the context, decisions, process, and outcome.',
      allAriaLabel: 'All projects',
      emptyEyebrow: 'No projects yet',
      emptyTitle: 'Projects are on the way.',
      emptyDescription: 'An empty project collection does not affect the profile or writing sections.',
      viewAriaLabel: (title: string) => `View project: ${title}`,
      tagsAriaLabel: 'Project tags',
      back: '← Back to projects',
      date: 'Date',
      areas: 'Areas',
      linksAriaLabel: 'Project links',
    },
    articles: {
      pageTitle: 'Articles',
      pageDescription: 'Writing about creative work, tools, and working methods.',
      eyebrow: 'Writing',
      headline: 'Ideas in progress are worth documenting.',
      introduction: 'Notes on creative process, working methods, and continuous learning.',
      allAriaLabel: 'All articles',
      emptyEyebrow: 'Coming soon',
      emptyTitle: 'Articles are on the way.',
      emptyDescription: 'This collection can remain empty while the rest of the site continues to work.',
      readMore: 'Read article',
      back: '← Back to articles',
    },
    socialLinksAriaLabel: 'Social media',
    notFound: {
      pageTitle: 'Page not found',
      pageDescription: 'This page does not exist or has moved.',
      headline: 'There is nothing here.',
      explanation: 'It may have moved, or it may never have existed.',
      backHome: 'Back to homepage',
    },
  },
} as const;

export function getUiText(language = 'zh-CN') {
  return uiText[getUiLocale(language)];
}

export function projectStatusLabel(
  status: 'shipped' | 'in-progress' | 'archived',
  language = 'zh-CN',
): string {
  const labels = getUiLocale(language) === 'en'
    ? { shipped: 'Published', 'in-progress': 'In progress', archived: 'Archived' }
    : { shipped: '已发布', 'in-progress': '进行中', archived: '已归档' };

  return labels[status];
}
