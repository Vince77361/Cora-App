// W8 감사 기록(설계 4장): 최근 100줄씩 — 시각, 명령, 협업 id 앞 8자, 실행자, 이유. "더 보기"(커서).
import { ApiError } from '../api.js';
import { h, setNotice } from '../dom.js';
import { auditTable, empty } from './common.js';

export async function render(container, ctx) {
  const notice = h('p', { class: 'notice', role: 'alert' });
  const listHost = h('div');
  const emptyLine = empty('감사 기록이 없어요.');
  emptyLine.hidden = true;
  const moreButton = h('button', { type: 'button', hidden: true }, '더 보기');
  container.append(h('h1', {}, '감사 기록'), notice, listHost, emptyLine, h('div', { class: 'more' }, moreButton));

  let tbody = null;
  let cursor = null;
  async function load() {
    moreButton.disabled = true;
    try {
      const params = cursor ? `?${new URLSearchParams({ cursor })}` : '';
      const page = await ctx.api.get(`/admin/api/audit-logs${params}`, { signal: ctx.signal });
      if (tbody === null) {
        const tableEl = auditTable(page.items);
        listHost.append(tableEl);
        tbody = tableEl.querySelector('tbody');
      } else {
        // 다음 쪽 줄은 같은 표에 이어 붙인다.
        tbody.append(...auditTable(page.items).querySelectorAll('tbody tr'));
      }
      cursor = page.nextCursor;
      moreButton.hidden = cursor === null;
      emptyLine.hidden = tbody.childElementCount !== 0;
      listHost.hidden = tbody.childElementCount === 0;
    } catch (error) {
      if (error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.isSessionRequired) return;
      setNotice(notice, error instanceof ApiError ? error.displayMessage : String(error?.message ?? error));
    } finally {
      moreButton.disabled = false;
    }
  }
  moreButton.addEventListener('click', () => void load());
  await load();
}
