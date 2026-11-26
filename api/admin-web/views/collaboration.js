// W5 협업 상세(설계 4장): show 출력(<pre>), 대화방 링크(OPERATOR 이상), 명령 버튼, 이 협업의 감사 기록(최근 20).
// 명령 버튼은 GET /admin/api/commands 결과로만 그린다(command-form.js decideCommandButtons). 명령을 실행하면
// 결과 줄을 보여 주고 상세를 새로 읽는다(단계·잔액·감사 기록이 바뀌었으므로).
import { ApiError } from '../api.js';
import { decideCommandButtons, openCommandForm } from '../command-form.js';
import { h, setNotice } from '../dom.js';
import { KIND_LABELS, auditTable, empty, formatAmount, formatTime } from './common.js';

export async function render(container, ctx) {
  const id = ctx.params[0].toLowerCase();
  const detailUrl = `/admin/api/collaborations/${id}`;

  const [detail, commands] = await Promise.all([
    ctx.api.get(detailUrl, { signal: ctx.signal }),
    ctx.api.get('/admin/api/commands', { signal: ctx.signal }),
  ]);

  const heading = h('h1');
  const meta = h('p', { class: 'secondary' });
  const notice = h('p', { class: 'notice', role: 'alert' });
  const resultHost = h('section', { class: 'command-result', hidden: true, 'aria-live': 'polite' });
  const summaryHost = h('dl', { class: 'summary' });
  const showPre = h('pre', { class: 'show-lines' });
  const roomHost = h('p');
  const buttonsHost = h('section', { class: 'command-buttons' });
  const formHost = h('div');
  const auditHost = h('div');

  container.append(
    h('p', {}, h('a', { href: '#/collaborations' }, '협업 목록')),
    heading,
    meta,
    notice,
    resultHost,
    summaryHost,
    h('section', {}, h('h2', {}, '상태(show)'), showPre),
    roomHost,
    buttonsHost,
    formHost,
    h('section', {}, h('h2', {}, '감사 기록'), auditHost),
  );

  let current = detail;
  let form = null;
  let busy = false;

  function drawDetail() {
    const { row } = current;
    ctx.setTitle(`협업 ${row.id.slice(0, 8)}`);
    heading.textContent = row.title;
    meta.replaceChildren(h('code', {}, row.id));
    summaryHost.replaceChildren(
      ...[
        ['종류', KIND_LABELS[row.kind] ?? row.kind],
        ['단계', row.stageLabel],
        ['멈춤 사유', current.haltedReason ?? '—'],
        ['보관액', formatAmount(row.escrowAmount)],
        ['기한', formatTime(row.dueAt)],
        ['마지막 변경', formatTime(row.updatedAt)],
      ].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))),
    );
    showPre.textContent = current.showLines.join('\n');
    // 대화방 id는 모든 역할에 오지만 대화 보기(W7)는 OPERATOR 이상만 연다(설계 3.7). 링크도 그 역할에만 그린다.
    roomHost.replaceChildren(
      ctx.can('OPERATOR') && current.conversationId
        ? h('a', { class: 'button', href: `#/conversations/${current.conversationId}` }, '대화 보기')
        : '',
    );
    roomHost.hidden = roomHost.childElementCount === 0;
    auditHost.replaceChildren(
      current.audit.length === 0 ? empty('감사 기록이 없어요.') : auditTable(current.audit, { withCollaboration: false }),
    );
    drawButtons();
  }

  function commandButton(label, spec, extra = {}) {
    const button = h(
      'button',
      { type: 'button', class: spec.needsStepUp ? 'money' : null, title: spec.summary, disabled: busy },
      label,
    );
    button.addEventListener('click', () => openForm(spec, label, extra));
    return button;
  }

  function drawButtons() {
    const { general, delivery } = decideCommandButtons(commands, current.haltedReason);
    const write = general.filter((c) => !c.needsStepUp);
    const money = general.filter((c) => c.needsStepUp);
    const groups = [
      // 납품 이의 두 버튼은 resolve-delivery의 decision을 정해 둔 채 돈 명령 확인 단계를 지난다.
      delivery.length > 0
        ? ['납품 이의', delivery.map((b) => commandButton(b.label, b.spec, { decision: b.decision }))]
        : null,
      write.length > 0 ? ['명령', write.map((c) => commandButton(c.name, c))] : null,
      money.length > 0 ? ['돈 명령', money.map((c) => commandButton(c.name, c))] : null,
    ].filter(Boolean);
    buttonsHost.replaceChildren(
      ...groups.map(([title, buttons]) =>
        h('div', { class: 'command-group' }, h('h2', {}, title), h('div', { class: 'button-row' }, buttons)),
      ),
    );
    buttonsHost.hidden = groups.length === 0;
  }

  function setButtonsDisabled(disabled) {
    for (const b of buttonsHost.querySelectorAll('button')) b.disabled = disabled;
  }

  function openForm(spec, label, extra) {
    if (busy) return;
    form?.close();
    const fixed = { ...extra };
    if (spec.flags.some((f) => f.name === 'collaboration')) fixed.collaboration = current.row.id;
    form = openCommandForm({
      host: formHost,
      spec,
      title: label === spec.name ? spec.name : `${label} (${spec.name})`,
      fixed,
      showLines: current.showLines,
      api: ctx.api,
      signal: ctx.signal,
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

  // 결과 줄을 보여 주고 상세를 다시 읽는다. 규칙이 거절한 명령(exitCode 1)은 경고로 보여 준다.
  async function showResult(title, result) {
    const failed = result.exitCode !== 0;
    resultHost.replaceChildren(
      h('h2', {}, failed ? `${title} — 실행하지 못했어요` : `${title} — 실행했어요`),
      h('pre', { class: failed ? 'warning' : null }, (result.lines ?? []).join('\n')),
    );
    resultHost.classList.toggle('failed', failed);
    resultHost.hidden = false;
    resultHost.scrollIntoView({ block: 'start' });
    await reload();
  }

  async function reload() {
    setNotice(notice, '');
    try {
      current = await ctx.api.get(detailUrl, { signal: ctx.signal });
      drawDetail();
    } catch (error) {
      if (error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.isSessionRequired) return;
      setNotice(
        notice,
        `상세를 다시 읽지 못했어요. ${error instanceof ApiError ? error.displayMessage : String(error?.message ?? error)}`,
      );
    }
  }

  drawDetail();
  // 화면을 떠나면 열린 폼(과 body에 붙인 대화 상자)을 지운다.
  return () => form?.close();
}
