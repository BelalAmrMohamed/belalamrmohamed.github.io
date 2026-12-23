import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TYPE_TO_SEGMENT,
  SEGMENT_TO_TYPE,
  isValidSlug,
  itemUrl,
  parseItemPath,
  escapeHtml,
} from '../public/js/site/item-path.js';

test('TYPE_TO_SEGMENT and SEGMENT_TO_TYPE stay inverse maps', () => {
  for (const [type, seg] of Object.entries(TYPE_TO_SEGMENT)) {
    assert.equal(SEGMENT_TO_TYPE[seg], type);
  }
});

test('isValidSlug accepts lowercase kebab slugs and rejects traversal/junk', () => {
  assert.equal(isValidSlug('encryption-methods'), true);
  assert.equal(isValidSlug('os-projects-maui-winforms'), true);
  assert.equal(isValidSlug('a'), true);
  assert.equal(isValidSlug(''), false);
  assert.equal(isValidSlug('UpperCase'), false);
  assert.equal(isValidSlug('../secret'), false);
  assert.equal(isValidSlug('foo/bar'), false);
  assert.equal(isValidSlug('-leading'), false);
  assert.equal(isValidSlug('trailing-'), false);
});

test('itemUrl returns /<segment>/<slug> or null', () => {
  assert.equal(itemUrl({ work_type: 'website', slug: 'encryption-methods' }), '/websites/encryption-methods');
  assert.equal(itemUrl({ work_type: 'app_tool', slug: 'clipbook' }), '/apps-tools/clipbook');
  assert.equal(itemUrl({ work_type: 'graphic_case', slug: 'brand-x' }), '/graphic-designs/brand-x');
  assert.equal(itemUrl({ work_type: 'ui_component', slug: 'sign-in-page' }), '/ui-components/sign-in-page');
  assert.equal(itemUrl({ work_type: 'edited_video', slug: 'promo-reel' }), '/videos/promo-reel');
  assert.equal(itemUrl({ work_type: 'unknown', slug: 'x' }), null);
  assert.equal(itemUrl({ work_type: 'website', slug: '' }), null);
  assert.equal(itemUrl(null), null);
});

test('parseItemPath parses valid detail routes and rejects others', () => {
  assert.deepEqual(parseItemPath('/websites/encryption-methods'), {
    workType: 'website', segment: 'websites', slug: 'encryption-methods',
  });
  assert.deepEqual(parseItemPath('/apps-tools/clipbook/'), {
    workType: 'app_tool', segment: 'apps-tools', slug: 'clipbook',
  });
  assert.equal(parseItemPath('/websites'), null);
  assert.equal(parseItemPath('/websites/a/b'), null);
  assert.equal(parseItemPath('/other/foo'), null);
  assert.equal(parseItemPath('/websites/Bad Slug'), null);
});

test('escapeHtml escapes all dangerous characters', () => {
  assert.equal(escapeHtml('<script>"a"&\'b\'</script>'), '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;');
});
