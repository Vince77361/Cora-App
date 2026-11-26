// dom.js의 속성 검사(checkAttribute)를 Node 내장 시험기로 확인한다: node --test api/admin-web/dom.test.mjs
// h()는 document가 필요해 브라우저에서만 돈다. 여기서는 DOM 없이 도는 검사 함수만 본다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAttribute } from './dom.js';

test('rejects inline handlers, style and srcdoc', () => {
  for (const name of ['onclick', 'ONLOAD', 'style', 'srcdoc', 'srcDoc']) {
    assert.throws(() => checkAttribute(name, 'x'), Error, name);
  }
});

test('allows URL attributes only with same-screen or https prefixes', () => {
  for (const url of ['#/todo', './login.html', '/admin/setup', 'https://example.com/a']) {
    assert.doesNotThrow(() => checkAttribute('href', url));
    assert.doesNotThrow(() => checkAttribute('src', url));
  }
  for (const url of ['javascript:alert(1)', ' javascript:x', 'JavaScript:x', 'data:text/html,x', 'http://example.com', '//evil.test/', '/v1/me', 'HTTPS://x']) {
    for (const name of ['href', 'src', 'action', 'formaction', 'HREF']) {
      assert.throws(() => checkAttribute(name, url), Error, `${name}=${url}`);
    }
  }
});

test('leaves ordinary attributes alone', () => {
  for (const name of ['id', 'type', 'aria-label', 'data-menu', 'role', 'title']) {
    assert.doesNotThrow(() => checkAttribute(name, 'javascript:x'));
  }
});
