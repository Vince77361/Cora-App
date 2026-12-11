// W6 신고 목록(설계 4장): 미처리/처리됨 탭, 칸 — 접수 시각·대상 종류·사유·대상의 협업(W5 링크)·신고자 글(OPERATOR 이상),
// "처리 완료"(resolve-report, 이유 입력). 50개씩 "더 보기"(커서). 탭은 주소(#/reports?resolved=true)에 둔다.
// 대화방 신고에는 OPERATOR 이상에게 "대화 보기"(W7) 링크를 대상 종류 옆에 둔다(Ruling A11 개정: 제안 단계 방은 협업이 없어
// W5를 거쳐 W7에 닿을 수 없다).
// "처리 완료"는 GET /admin/api/commands 목록에 resolve-report가 있을 때만(OPERATOR 이상) 그린다. 서버가 역할을 다시 검사한다.
import { ApiError } from '../api.js';
import { openCommandForm } from '../command-form.js';
import { h, setNotice } from '../dom.js';
import {
  TARGET_LABELS,
  canSuspendFromReport,
  conversationHashOf,
  resolveReportSpec,
  suspendReportedUserSpec,
} from '../mediation.js';
import { collaborationHash, collaborationLink, empty, formatTime, linkRow, table } from './common.js';

const TABS = [
  { resolved: false, label: '미처리', hash: '#/reports' },
  { resolved: true, label: '처리됨', hash: '#/reports?resolved=true' },
];
const DONE_LABEL = '처리 완료';
const SUSPEND_LABEL = '이용 정지';

function messageOf(error) {
  return error instanceof ApiError ? error.displayMessage : String(error?.message ?? error);
}

export async function render(container, ctx) {
  const resolved = ctx.query.get('resolved') === 'true';
  const commands = await ctx.api.get('/admin/api/commands', { signal: ctx.signal });
  // 처리된 신고에는 "처리 완료"가 뜻이 없다(서버도 "이미 처리 완료로 표시한 신고예요."로 거절한다).
  const resolveSpec = resolved ? null : resolveReportSpec(commands);
  // "이용 정지"는 사용자 신고 줄에만, 처리 여부와 상관없이 둔다(정지는 신고를 처리 완료로 표시하지 않는다). 서버가 역할을 다시 검사한다.
  const suspendSpec = suspendReportedUserSpec(commands);
  // 신고자 글은 OPERATOR 이상만(서버가 VIEWER에게는 null을 준다). 칸도 그 역할에만 그린다.
  const withDetail = ctx.can('OPERATOR');
  // 대화 보기(W7)는 OPERATOR 이상만 연다(설계 3.7). 링크도 그 역할에만 그린다(서버가 역할·열람 조건을 다시 검사한다).
  const withRoomLink = ctx.can('OPERATOR');

  const notice = h('p', { class: 'notice', role: 'alert' });
  const resultHost = h('section', { class: 'command-result', hidden: true, 'aria-live': 'polite' });
  const formHost = h('div');
  const listHost = h('div');
  const emptyLine = empty(resolved ? '처리된 신고가 없어요.' : '미처리 신고가 없어요.');
  emptyLine.hidden = true;
  const moreButton = h('button', { type: 'button', hidden: true }, '더 보기');

  container.append(
    h('h1', {}, '신고'),
    h(
      'nav',
      { class: 'tabs', 'aria-label': '신고 상태' },
      TABS.map((tab) =>
        h('a', { href: tab.hash, 'aria-current': tab.resolved === resolved ? 'page' : null }, tab.label),
      ),
    ),
    notice,
    resultHost,
    formHost,
    listHost,
    emptyLine,
    h('div', { class: 'more' }, moreButton),
  );

  let tbody = null;
  let cursor = null;
  let form = null;
  let busy = false;
  // 읽기 세대. 처리 완료 뒤 다시 읽기와 "더 보기"가 겹치면 늦게 온 앞 세대 응답이 새 표에 붙지 않게 버린다(T11 Minor 4).
  let generation = 0;

  const headers = [
    '접수 시각',
    '대상 종류',
    '사유',
    '대상의 협업',
    ...(withDetail ? ['신고자 글'] : []),
    ...(resolveSpec || suspendSpec ? ['처리'] : []),
  ];

  function doneButton(report) {
    const button = h('button', { type: 'button', class: 'report-done', disabled: busy }, DONE_LABEL);
    button.addEventListener('click', () =>
      openForm(report, resolveSpec, `${DONE_LABEL} (${resolveSpec.name})`),
    );
    return button;
  }

  function suspendButton(report) {
    const button = h('button', { type: 'button', class: 'report-done', disabled: busy }, SUSPEND_LABEL);
    button.addEventListener('click', () =>
      openForm(report, suspendSpec, `${SUSPEND_LABEL} (${suspendSpec.name})`),
    );
    return button;
  }

  function roomLink(report) {
    const hash = withRoomLink ? conversationHashOf(report) : null;
    return hash ? [' · ', h('a', { href: hash }, '대화 보기')] : null;
  }

  function row(report) {
    const tr = h(
      'tr',
      {},
      h('td', { class: 'nowrap' }, formatTime(report.createdAt)),
      h('td', {}, TARGET_LABELS[report.targetKind] ?? report.targetKind, roomLink(report)),
      h('td', {}, report.reason),
      h('td', {}, collaborationLink(report.collaborationId)),
      withDetail ? h('td', { class: 'report-detail' }, report.detail ?? '—') : null,
      resolveSpec || suspendSpec
        ? h(
            'td',
            { class: 'nowrap' },
            resolveSpec ? doneButton(report) : null,
            resolveSpec && canSuspendFromReport(suspendSpec, report) ? ' ' : null,
            canSuspendFromReport(suspendSpec, report) ? suspendButton(report) : null,
          )
        : null,
    );
    return report.collaborationId ? linkRow(tr, collaborationHash(report.collaborationId), ctx) : tr;
  }

  function setButtonsDisabled(disabled) {
    for (const b of listHost.querySelectorAll('button.report-done')) b.disabled = disabled;
  }

  function openForm(report, spec, title) {
    if (busy || !spec) return;
    form?.close();
    form = openCommandForm({
      host: formHost,
      spec,
      title,
      fixed: { report: report.id },
      api: ctx.api,
      // 쓰기 요청은 화면을 떠나도 끊지 않는다(서버는 이미 처리했을 수 있고, 끊으면 결과를 잃는다).
      signal: undefined,
      onBusy: (value) => {
        busy = value;
        setButtonsDisabled(value);
      },
      onResult: ({ title, result }) => void showResult(title, result),
      onClose: () => {
        form = null;
      },
    });
    formHost.scrollIntoView({ block: 'start' });
  }

  // 결과 줄을 보여 주고 목록을 처음부터 다시 읽는다(처리한 신고가 미처리 탭에서 빠진다).
  async function showResult(title, result) {
    if (ctx.signal.aborted) return;
    const failed = result.exitCode !== 0;
    resultHost.replaceChildren(
      h('h2', {}, failed ? `${title} — 실행하지 못했어요` : `${title} — 실행했어요`),
      h('pre', { class: failed ? 'warning' : null }, (result.lines ?? []).join('\n')),
    );
    resultHost.classList.toggle('failed', failed);
    resultHost.hidden = false;
    resultHost.scrollIntoView({ block: 'start' });
    tbody = null;
    cursor = null;
    listHost.replaceChildren();
    await load();
  }

  async function load() {
    generation += 1;
    const mine = generation;
    moreButton.disabled = true;
    setNotice(notice, '');
    try {
      const params = new URLSearchParams({ resolved: String(resolved) });
      if (cursor) params.set('cursor', cursor);
      const page = await ctx.api.get(`/admin/api/reports?${params}`, { signal: ctx.signal });
      if (mine !== generation) return;
      const rows = page.items.map(row);
      if (tbody === null) {
        const tableEl = table(headers, rows);
        listHost.append(tableEl);
        tbody = tableEl.querySelector('tbody');
      } else {
        // 다음 쪽 줄은 같은 표에 이어 붙인다.
        tbody.append(...rows);
      }
      cursor = page.nextCursor;
      moreButton.hidden = cursor === null;
      emptyLine.hidden = tbody.childElementCount !== 0;
      listHost.hidden = tbody.childElementCount === 0;
    } catch (error) {
      if (mine !== generation) return;
      if (error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.isSessionRequired) return;
      setNotice(notice, messageOf(error));
    } finally {
      if (mine === generation) moreButton.disabled = false;
    }
  }

  moreButton.addEventListener('click', () => void load());
  await load();
  // 화면을 떠나면 열린 폼(과 body에 붙인 대화 상자)을 지운다.
  return () => form?.close();
}
