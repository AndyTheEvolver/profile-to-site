import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDate } from '../src/core/content';
import { getUiLocale, getUiText, projectStatusLabel } from '../src/site/i18n';

test('未指定语言和中文语言标签使用简体中文界面', () => {
  assert.equal(getUiLocale(), 'zh');
  assert.equal(getUiLocale('zh-CN'), 'zh');
  assert.equal(getUiText().navigation.home, '首页');
  assert.equal(projectStatusLabel('in-progress'), '进行中');
  assert.equal(formatDate(new Date('2026-05-02'), 'fr'), '2026年5月2日');
});

test('所有 en 开头的语言标签使用英文单语界面', () => {
  assert.equal(getUiLocale('en'), 'en');
  assert.equal(getUiLocale('en-US'), 'en');
  assert.equal(getUiLocale('EN-gb'), 'en');
  assert.equal(getUiText('en-US').navigation.home, 'Home');
  assert.equal(getUiText('en').articles.readMore, 'Read article');
  assert.equal(projectStatusLabel('archived', 'en-GB'), 'Archived');
  assert.equal(formatDate(new Date('2026-05-02'), 'en-GB'), 'May 2, 2026');
});
