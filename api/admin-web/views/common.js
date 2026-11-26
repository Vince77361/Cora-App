// 화면(W3·W4·W5·W8)이 같이 쓰는 표시 도우미. 글은 모두 dom.js의 h()로 텍스트로만 넣는다.
import { h } from '../dom.js';

// 협업 종류의 이름(Task 6 보고의 제목 규칙과 같은 말).
export const KIND_LABELS = { STORE_OFFER: '가게 오퍼', BRAND_CONTRACT: '브랜드 계약' };

// 협업 목록의 단계 거름(설계 4장 W4: 전체·진행 중·멈춤·끝남). 값은 서버 허용 목록 그대로.
export const STAGE_FILTERS = [
  { value: 'all', label: '전체' },
  { value: 'active', label: '진행 중' },
  { value: 'halted', label: '멈춤' },
  { value: 'ended', label: '끝남' },
];

// 운영은 한국 시각으로 본다(서버 시각은 ISO 문자열).
const TIME_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso) : TIME_FORMAT.format(date);
}

export function formatAmount(amount) {
  return typeof amount === 'number' ? `${amount.toLocaleString('ko-KR')}원` : '—';
}

// 사람·협업 id는 앞 8자만 보여 준다(설계 4장).
export function id8(id) {
  return id ? String(id).slice(0, 8) : '—';
}

export function collaborationHash(id) {
  return `#/collaborations/${id}`;
}

// 표 한 줄을 눌러 다른 화면으로 간다. 키보드로는 줄 안의 링크로 간다.
export function linkRow(tr, hash, ctx) {
  tr.classList.add('clickable');
  tr.addEventListener('click', (event) => {
    // 링크·버튼을 누른 것은 그쪽이 처리한다. 글을 고르려고 끈 것은 이동하지 않는다.
    if (event.target.closest('a, button')) return;
    if (window.getSelection()?.toString()) return;
    ctx.navigate(hash);
  });
  return tr;
}

// 협업 id 앞 8자 링크(없으면 —).
export function collaborationLink(id) {
  return id ? h('a', { href: collaborationHash(id) }, h('code', {}, id8(id))) : '—';
}

export function table(headers, rows) {
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, headers.map((text) => h('th', { scope: 'col' }, text)))),
      h('tbody', {}, rows),
    ),
  );
}

// 협업 줄(CollaborationRow) 표. W3의 두 묶음과 W4가 쓴다.
export const COLLABORATION_HEADERS = ['id', '종류', '단계', '가게·캠페인', '보관액', '기한', '마지막 변경'];

export function collaborationRow(row, ctx) {
  return linkRow(
    h(
      'tr',
      {},
      h('td', {}, collaborationLink(row.id)),
      h('td', {}, KIND_LABELS[row.kind] ?? row.kind),
      h('td', {}, row.stageLabel),
      h('td', {}, row.title),
      h('td', { class: 'num' }, formatAmount(row.escrowAmount)),
      h('td', {}, formatTime(row.dueAt)),
      h('td', {}, formatTime(row.updatedAt)),
    ),
    collaborationHash(row.id),
    ctx,
  );
}

export function collaborationTable(rows, ctx) {
  return table(COLLABORATION_HEADERS, rows.map((row) => collaborationRow(row, ctx)));
}

// 감사 기록 줄. 협업 상세에서는 협업 칸을 뺀다(withCollaboration=false).
export function auditTable(rows, { withCollaboration = true } = {}) {
  const headers = ['시각', '명령', ...(withCollaboration ? ['협업'] : []), '실행자', '이유'];
  return table(
    headers,
    rows.map((row) =>
      h(
        'tr',
        {},
        h('td', { class: 'nowrap' }, formatTime(row.createdAt)),
        h('td', {}, h('code', {}, row.command)),
        withCollaboration ? h('td', {}, collaborationLink(row.collaborationId)) : null,
        h('td', {}, row.operator),
        h('td', {}, row.reason),
      ),
    ),
  );
}

export function empty(text) {
  return h('p', { class: 'secondary' }, text);
}
