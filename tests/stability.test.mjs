// 빈 결과·느린 응답·실패 상태가 한 곳의 문구로 정의되고 화면과 스크립트가 그 값을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { FIELDS } from '../config/fields.mjs';
import { stateCopy } from '../src/core/copy.mjs';
import { dispatch } from '../src/server/app.mjs';
import * as R from '../src/server/render.mjs';
import { NOW, SITE, jsonIsland, readClient, readSnapshot, textOf } from './render_helpers.mjs';

const FIXTURE = readSnapshot();
const PAGE = { now: NOW, siteUrl: SITE };
const js = readClient('app.js');

test('상태 문구: 새 상태 여섯 가지가 비어 있지 않다', () => {
  for (const key of ['findEmpty', 'findError', 'recheckSlow', 'recheckCaution', 'studioEmpty', 'draftEmpty']) {
    assert.equal(stateCopy[key]?.key, key);
    assert.ok(stateCopy[key].text.length > 5, key);
  }
});

test('상태 문구: 모든 화면이 같은 값을 스크립트에 넘긴다', async () => {
  const pages = ['/', '/f', `/f/${FIELDS[0].key}`, '/insights', '/studio', '/about', '/status', '/no-such-page'];
  for (const pathname of pages) {
    const { body } = await dispatch({ ...PAGE, snapshot: FIXTURE, env: {}, pathname });
    const data = jsonIsland(body, 'state-data');
    assert.ok(data, pathname);
    for (const key of ['rechecking', 'recheckSlow', 'recheckCaution', 'recheckFailed', 'recheckExists', 'findEmpty', 'findError', 'studioEmpty', 'draftEmpty', 'slow', 'empty']) {
      assert.equal(data[key], stateCopy[key].text, `${pathname} ${key}`);
    }
    assert.equal(data.recheckOk, stateCopy.recheckNone.text);
  }
});

test('스크립트: 기다림·느림·실패·빈 결과마다 상태 표식과 문구가 있다', () => {
  assert.doesNotThrow(() => new Script(js), '문법 오류 없음');
  for (const k of ['state-data', 'data-state', "'pending'", "'slow'", "'error'", "'empty'", "'filled'", "'caution'", "'ok'", "'hits'", "'hidden'", "'ready'", '1200', "'다시 확인'"]) {
    assert.ok(js.includes(k), k);
  }
  // 대체 문구는 서버 문구와 같은 글자여야 한다.
  const used = [...js.matchAll(/ST\('(\w+)', '([^']*)'\)/g)];
  const source = { ...stateCopy, recheckOk: stateCopy.recheckNone };
  for (const [, key, fallback] of used) assert.equal(fallback, source[key].text, key);
  const keys = new Set(used.map((m) => m[1]));
  for (const key of ['rechecking', 'recheckSlow', 'recheckOk', 'recheckExists', 'recheckCaution', 'recheckFailed', 'findEmpty', 'findError', 'draftEmpty']) {
    assert.ok(keys.has(key), key);
  }
  assert.match(js, /showMessage\(ST\('findError', [^)]*\), 'error'\)/);
  assert.match(js, /showMessage\(ST\('findEmpty', [^)]*\), 'empty'\)/);
});

test('빈 결과: 빈 문서가 하나도 없으면 홈과 분야가 안내와 다음 행동을 보여 준다', () => {
  const snapshot = readSnapshot();
  for (const n of Object.values(snapshot.names)) n.wiki.status = 'exists';
  const home = R.renderHomePage({ ...PAGE, snapshot }).html;
  const field = R.renderFieldPage({ ...PAGE, snapshot, fieldKey: FIELDS[0].key }).html;
  for (const html of [home, field]) {
    assert.ok(html.includes('data-state="empty"'));
    assert.ok(textOf(html).includes(stateCopy.empty.text));
    assert.ok(html.includes(stateCopy.empty.actionLabel));
  }
});

test('실패: 화면을 만들다 오류가 나면 500과 안내를 보낸다', async () => {
  const broken = { ...FIXTURE, names: new Proxy({}, { ownKeys() { throw new Error('깨진 스냅샷'); } }) };
  const res = await dispatch({ ...PAGE, snapshot: broken, env: {}, pathname: '/n/any' });
  assert.equal(res.status, 500);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  const text = textOf(res.body);
  assert.ok(text.includes('화면을 만들지 못했다'));
  assert.ok(text.includes('잠시 뒤 다시 시도한다. 저장된 측정 결과는 그대로 있다.'));
  assert.ok(res.body.includes('<a class="primary" href="/">첫 화면으로</a>'));
});

test('없는 주소: 404와 안내를 보내고 검색을 막는 표식은 없다', async () => {
  for (const pathname of ['/no-such-page', '/n/no-such-slug', '/studio/no-such-page', '/og/no-such.svg']) {
    const res = await dispatch({ ...PAGE, snapshot: FIXTURE, env: {}, pathname });
    assert.equal(res.status, 404, pathname);
    const html = res.body;
    assert.ok(textOf(html).includes('찾는 페이지가 없다'), pathname);
    assert.equal(/<meta name="robots"/.test(html), false);
  }
});
