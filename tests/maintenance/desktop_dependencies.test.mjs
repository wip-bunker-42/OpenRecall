import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

test('WebdriverIO can query HTML with the updated selector dependencies', () => {
  const require = createRequire(import.meta.url);
  const { load } = createRequire(require.resolve('webdriverio'))('cheerio');
  const $ = load('<section><p data-card="1">سؤال</p><p>جواب</p></section>');
  assert.equal($('section > p[data-card="1"]').text(), 'سؤال');
  assert.equal($('section > p:last').text(), 'جواب');
  assert.equal($('p').filter(':first').length, 1);
});
