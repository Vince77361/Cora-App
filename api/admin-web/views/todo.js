// W3 처리할 일(홈, 설계 4장): 일곱 묶음의 건수와 목록. 협업이 있는 줄을 누르면 협업 상세(W5)로 간다.
import { h } from '../dom.js';
import {
  collaborationHash,
  collaborationLink,
  collaborationTable,
  empty,
  formatAmount,
  formatTime,
  linkRow,
  table,
} from './common.js';

// 신고 대상 종류(설계 4장 W6 "사용자·대화방").
const TARGET_LABELS = { USER: '사용자', CONVERSATION: '대화방' };

function settlementTable(items, ctx) {
  return table(
    ['협업', '가게·캠페인', '상태', '자료 출처', '지급액', '환급액', '자동 확인', '만든 시각'],
    items.map((s) =>
      linkRow(
        h(
          'tr',
          {},
          h('td', {}, collaborationLink(s.collaborationId)),
          h('td', {}, s.title),
          h('td', {}, s.status),
          h('td', {}, s.evidenceSource),
          h('td', { class: 'num' }, formatAmount(s.payoutAmount)),
          h('td', { class: 'num' }, formatAmount(s.refundAmount)),
          h('td', {}, formatTime(s.confirmDueAt)),
          h('td', {}, formatTime(s.createdAt)),
        ),
        collaborationHash(s.collaborationId),
        ctx,
      ),
    ),
  );
}

// 지급·환급 줄. 다시 보내기 명령(retry-payout·retry-refund)에 그 id가 필요해 전체 id를 보여 준다.
function transferTable(items, ctx, { idHeader, withSchedule }) {
  return table(
    [idHeader, '협업', '가게·캠페인', '상태', '금액', ...(withSchedule ? ['지급일'] : []), '만든 시각'],
    items.map((t) =>
      linkRow(
        h(
          'tr',
          {},
          h('td', {}, h('code', { class: 'select-all' }, t.id)),
          h('td', {}, collaborationLink(t.collaborationId)),
          h('td', {}, t.title),
          h('td', {}, t.status),
          h('td', { class: 'num' }, formatAmount(t.amount)),
          withSchedule ? h('td', {}, formatTime(t.scheduledFor)) : null,
          h('td', {}, formatTime(t.createdAt)),
        ),
        collaborationHash(t.collaborationId),
        ctx,
      ),
    ),
  );
}

function reportTable(items, ctx) {
  // 신고자 글은 OPERATOR 이상만(서버가 VIEWER에게는 null을 준다). 칸도 그 역할에만 그린다.
  const withDetail = ctx.can('OPERATOR');
  return table(
    ['접수 시각', '대상', '사유', '협업', ...(withDetail ? ['신고자 글'] : [])],
    items.map((r) => {
      const tr = h(
        'tr',
        {},
        h('td', { class: 'nowrap' }, formatTime(r.createdAt)),
        h('td', {}, TARGET_LABELS[r.targetKind] ?? r.targetKind),
        h('td', {}, r.reason),
        h('td', {}, collaborationLink(r.collaborationId)),
        withDetail ? h('td', {}, r.detail ?? '—') : null,
      );
      return r.collaborationId ? linkRow(tr, collaborationHash(r.collaborationId), ctx) : tr;
    }),
  );
}

// 묶음 순서와 이름. 순서는 설계 4장 W3 그대로, 이름은 그 묶음 설명을 줄인 말.
const GROUPS = [
  { key: 'haltedCollaborations', title: '멈춘 협업', draw: (items, ctx) => collaborationTable(items, ctx) },
  { key: 'deliveryDisputes', title: '납품 이의', draw: (items, ctx) => collaborationTable(items, ctx) },
  { key: 'openReports', title: '미처리 신고', draw: reportTable },
  { key: 'disputedSettlements', title: '이의 제기된 정산', draw: settlementTable },
  { key: 'unconfirmedCaptureSettlements', title: '캡처로 만든 확인 전 정산', draw: settlementTable },
  {
    key: 'payoutsToRetry',
    title: '실패했거나 지급일이 지난 지급',
    draw: (items, ctx) => transferTable(items, ctx, { idHeader: '지급 id', withSchedule: true }),
  },
  {
    key: 'refundsToRetry',
    title: '보내지 못한 환급',
    draw: (items, ctx) => transferTable(items, ctx, { idHeader: '환급 id', withSchedule: false }),
  },
];

export async function render(container, ctx) {
  const todo = await ctx.api.get('/admin/api/todo', { signal: ctx.signal });
  const total = GROUPS.reduce((sum, g) => sum + (todo[g.key]?.count ?? 0), 0);

  // Element.append는 null을 "null" 글자로 넣으므로 빈 칸은 배열에서 뺀다.
  const top = [h('h1', {}, '처리할 일')];
  if (total === 0) top.push(empty('지금 처리할 일이 없어요.'));
  container.append(
    ...top,
    h(
      'nav',
      { class: 'todo-counts', 'aria-label': '묶음' },
      GROUPS.map((g) =>
        h(
          'a',
          { href: `#/todo`, class: 'todo-count', 'data-group': g.key },
          h('span', {}, g.title),
          h('strong', {}, String(todo[g.key]?.count ?? 0)),
        ),
      ),
    ),
  );

  for (const group of GROUPS) {
    const data = todo[group.key] ?? { count: 0, items: [] };
    const section = h(
      'section',
      { class: 'todo-group', id: `group-${group.key}` },
      h('h2', {}, `${group.title} `, h('span', { class: 'count' }, String(data.count))),
      data.items.length === 0 ? empty('없어요.') : group.draw(data.items, ctx),
      data.count > data.items.length ? empty(`오래 기다린 ${data.items.length}건만 보여요.`) : null,
    );
    container.append(section);
  }

  // 위쪽 건수를 누르면 그 묶음으로 내려간다(해시를 바꾸지 않아 화면을 다시 그리지 않는다).
  for (const link of container.querySelectorAll('.todo-count')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      container.querySelector(`#group-${link.dataset.group}`)?.scrollIntoView({ block: 'start' });
    });
  }
}
