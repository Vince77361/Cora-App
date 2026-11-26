// W4 협업 목록(설계 4장): 단계 거름, 협업 id 검색, "더 보기"(커서, 50개씩).
// 거름·검색어는 주소(#/collaborations?stage=…&q=…)에 둔다: 세션이 끝나 다시 로그인해도, 상세에서 돌아와도 그대로다.
import { ApiError } from '../api.js';
import { h, setNotice } from '../dom.js';
import { STAGE_FILTERS, collaborationRow, COLLABORATION_HEADERS, empty } from './common.js';

const STAGES = new Set(STAGE_FILTERS.map((f) => f.value));
// 서버가 받는 id 검색 모양(소문자 16진수와 '-', 1~36자). 미리 맞춰 400 대신 바로 알려 준다.
const ID_PREFIX = /^[0-9a-f-]{1,36}$/;

export async function render(container, ctx) {
  const stage = STAGES.has(ctx.query.get('stage')) ? ctx.query.get('stage') : 'all';
  const q = (ctx.query.get('q') ?? '').trim().toLowerCase();

  const stageSelect = h(
    'select',
    { id: 'collab-stage', name: 'stage', value: stage },
    STAGE_FILTERS.map((f) => h('option', { value: f.value }, f.label)),
  );
  const searchInput = h('input', {
    id: 'collab-q',
    name: 'q',
    type: 'search',
    value: q,
    maxlength: '36',
    placeholder: '협업 id 앞부분',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const notice = h('p', { class: 'notice', role: 'alert' });
  const form = h(
    'form',
    { class: 'filter-bar', method: 'post', role: 'search' },
    h('div', { class: 'field' }, h('label', { for: 'collab-stage' }, '단계'), stageSelect),
    h('div', { class: 'field grow' }, h('label', { for: 'collab-q' }, '협업 id'), searchInput),
    h('button', { type: 'submit', class: 'primary' }, '찾기'),
  );

  // "더 보기"로 줄을 이어 붙이려고 tbody를 직접 둔다.
  const tbody = h('tbody');
  const list = h(
    'div',
    { class: 'table-wrap' },
    h('table', {}, h('thead', {}, h('tr', {}, COLLABORATION_HEADERS.map((t) => h('th', { scope: 'col' }, t)))), tbody),
  );
  const emptyLine = empty('협업이 없어요.');
  const moreButton = h('button', { type: 'button', hidden: true }, '더 보기');

  container.append(h('h1', {}, '협업'), form, notice, list, emptyLine, h('div', { class: 'more' }, moreButton));

  function go(nextStage, nextQ) {
    const params = new URLSearchParams();
    if (nextStage !== 'all') params.set('stage', nextStage);
    if (nextQ !== '') params.set('q', nextQ);
    const query = params.toString();
    ctx.navigate(query === '' ? '#/collaborations' : `#/collaborations?${query}`);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const nextQ = searchInput.value.trim().toLowerCase();
    if (nextQ !== '' && !ID_PREFIX.test(nextQ)) {
      setNotice(notice, '협업 id는 숫자, a~f, -로만 찾을 수 있어요.');
      return;
    }
    go(stageSelect.value, nextQ);
  });
  stageSelect.addEventListener('change', () => go(stageSelect.value, searchInput.value.trim().toLowerCase()));

  let cursor = null;
  async function load() {
    const params = new URLSearchParams({ stage });
    if (q !== '') params.set('q', q);
    if (cursor) params.set('cursor', cursor);
    moreButton.disabled = true;
    try {
      const page = await ctx.api.get(`/admin/api/collaborations?${params}`, { signal: ctx.signal });
      tbody.append(...page.items.map((row) => collaborationRow(row, ctx)));
      cursor = page.nextCursor;
      moreButton.hidden = cursor === null;
      list.hidden = tbody.childElementCount === 0;
      emptyLine.hidden = tbody.childElementCount !== 0;
    } catch (error) {
      if (error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.isSessionRequired) return;
      setNotice(notice, error instanceof ApiError ? error.displayMessage : String(error?.message ?? error));
    } finally {
      moreButton.disabled = false;
    }
  }
  moreButton.addEventListener('click', () => void load());

  if (q !== '' && !ID_PREFIX.test(q)) {
    setNotice(notice, '협업 id는 숫자, a~f, -로만 찾을 수 있어요.');
    list.hidden = true;
    emptyLine.hidden = true;
    return;
  }
  await load();
}
