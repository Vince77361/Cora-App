// W7 대화 보기(설계 4장 W7, 6.2): show-conversation 결과(최근 50, "더 보기"로 200) + 운영팀 메시지 칸.
// - 신고·멈춤·이의가 있는 방만 열린다(R13). 아니면 서버가 403 "신고나 분쟁이 있는 대화만 볼 수 있어요."를 준다.
// - 열 때마다(다시 읽을 때도) 서버가 감사 기록을 한 줄 남긴다. 그래서 "더 보기"는 한 번에 최대(200)로 간다.
// - 누가 썼는지는 "의뢰자"·"크리에이터"·"안내"로만 보여 준다(mediation.js writerLabel). 모양이 다른 줄은 서버 줄 그대로.
// - 운영팀 메시지: 글 1~500자(코드 포인트) + 사유 5~500자 → "실행할까요?" 확인 → 보내기. 보낸 뒤 목록을 새로 읽는다.
//   방이 열려 있지 않으면 409 "지금은 이 대화방에 메시지를 보낼 수 없어요.".
import { ApiError } from '../api.js';
import { WRITE_DIALOG, reasonProblem } from '../command-form.js';
import { h, setNotice } from '../dom.js';
import {
  NOTE_MAX,
  READ_MAX,
  collaborationIdOfHeader,
  hasMore,
  noteLength,
  noteProblem,
  parseConversationLines,
  readLimit,
  roomErrorText,
} from '../mediation.js';
import { collaborationHash, formatTime, table } from './common.js';

const SEND = '보내기';
const CANCEL = '취소';

function messageOf(error) {
  if (error instanceof ApiError && (error.status === 403 || error.status === 409)) {
    return roomErrorText(error.status, error.code, error.message);
  }
  return error instanceof ApiError ? error.displayMessage : String(error?.message ?? error);
}

export async function render(container, ctx) {
  const id = ctx.params[0].toLowerCase();
  const limit = readLimit(ctx.query.get('limit'));
  const readUrl = `/admin/api/conversations/${id}?limit=${limit}`;
  ctx.setTitle(`대화 ${id.slice(0, 8)}`);

  const backHost = h('p', {}, h('a', { href: '#/reports' }, '신고 목록'));
  const headerLine = h('p', { class: 'secondary conversation-header' });
  const notice = h('p', { class: 'notice', role: 'alert' });
  const listHost = h('div');
  const moreButton = h('button', { type: 'button', hidden: true }, '더 보기');
  const noteHost = h('section', { hidden: true });

  container.append(
    backHost,
    h('h1', {}, '대화 보기'),
    h('p', { class: 'secondary' }, h('code', {}, id)),
    headerLine,
    notice,
    listHost,
    h('div', { class: 'more' }, moreButton),
    noteHost,
  );

  moreButton.addEventListener('click', () => {
    // 한도를 주소에 둔다(새로 고침해도 같은 범위). 다시 열면 감사 기록이 한 줄 더 남는다.
    ctx.navigate(`#/conversations/${id}?limit=${READ_MAX}`);
  });

  // 목록을 읽어 그린다. 403(조건 밖·역할 모자람)이면 문구만 보여 주고 메시지 칸을 그리지 않는다.
  async function load() {
    let result;
    try {
      result = await ctx.api.get(readUrl, { signal: ctx.signal });
    } catch (error) {
      if (error?.name === 'AbortError') return false;
      if (error instanceof ApiError && error.isSessionRequired) return false;
      setNotice(notice, messageOf(error));
      listHost.replaceChildren();
      moreButton.hidden = true;
      if (error instanceof ApiError && error.status === 403) noteHost.hidden = true;
      return false;
    }
    if (result.exitCode !== 0) {
      // 규칙이 거절한 읽기(예: 방이 없어짐)는 서버 줄을 경고로 보여 준다.
      setNotice(notice, '');
      listHost.replaceChildren(h('pre', { class: 'warning' }, (result.lines ?? []).join('\n')));
      moreButton.hidden = true;
      return false;
    }
    const { header, messages } = parseConversationLines(result.lines);
    headerLine.textContent = header;
    const collaborationId = collaborationIdOfHeader(header);
    backHost.replaceChildren(
      collaborationId
        ? h('a', { href: collaborationHash(collaborationId) }, '협업 상세')
        : h('a', { href: '#/reports' }, '신고 목록'),
    );
    listHost.replaceChildren(
      messages.length === 0
        ? h('p', { class: 'secondary' }, '메시지가 없어요.')
        : table(
            ['번호', '시각', '쓴 사람', '내용'],
            messages.map((m) =>
              m.raw !== undefined
                ? h('tr', {}, h('td', { colspan: '4' }, h('code', { class: 'message-text' }, m.raw)))
                : h(
                    'tr',
                    {},
                    h('td', { class: 'num' }, `#${m.seq}`),
                    h('td', { class: 'nowrap' }, formatTime(m.at)),
                    h('td', { class: 'nowrap' }, m.writer),
                    h('td', { class: 'message-text' }, m.content),
                  ),
            ),
          ),
    );
    moreButton.hidden = !hasMore(messages.length, limit);
    return true;
  }

  // ---------- 운영팀 메시지 칸 ----------
  const textInput = h('textarea', { id: 'note-text', name: 'text', rows: '4', autocomplete: 'off' });
  const counter = h('span', { class: 'hint' });
  const reasonInput = h('input', { id: 'note-reason', name: 'reason', type: 'text', maxlength: '500', autocomplete: 'off' });
  const problemLine = h('p', { class: 'hint command-problem' });
  const formNotice = h('p', { class: 'notice', role: 'alert' });
  const resultHost = h('section', { class: 'command-result', hidden: true, 'aria-live': 'polite' });
  const sendButton = h('button', { type: 'submit', class: 'primary', disabled: true }, SEND);
  let busy = false;

  const form = h(
    'form',
    { class: 'command-form', method: 'post', novalidate: true },
    h('h2', {}, '운영팀 메시지'),
    h('p', { class: 'secondary' }, '두 사람 모두에게 "Cora 운영팀: …" 안내 줄로 보여요.'),
    h('div', { class: 'field' }, h('label', { for: 'note-text' }, '보낼 글'), textInput, counter),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'note-reason' }, '사유'),
      reasonInput,
      h('span', { class: 'hint' }, '5~500자. 감사 기록에 남아요.'),
    ),
    formNotice,
    problemLine,
    h('div', { class: 'dialog-actions' }, sendButton),
  );

  // 확인 대화 상자(쓰기 명령과 같은 "실행할까요?" 한 번). 보낼 글과 사유를 그대로 다시 보여 준다.
  const dialogText = h('p', { class: 'message-text' });
  const dialogReason = h('p', { class: 'secondary' });
  const dialogSend = h('button', { type: 'button', class: 'primary' }, SEND);
  const dialogCancel = h('button', { type: 'button', autofocus: true }, CANCEL);
  const dialog = h(
    'dialog',
    { class: 'command-dialog', 'aria-labelledby': 'note-dialog-title' },
    h('h2', { id: 'note-dialog-title' }, WRITE_DIALOG.title),
    dialogText,
    dialogReason,
    h('div', { class: 'dialog-actions' }, dialogCancel, dialogSend),
  );

  function problems() {
    const list = [];
    if (busy) list.push('보내는 중이에요.');
    const p = noteProblem(textInput.value);
    if (p) list.push(p);
    const r = reasonProblem(reasonInput.value);
    if (r) list.push(r);
    return list;
  }

  function update() {
    const list = problems();
    sendButton.disabled = list.length > 0;
    dialogSend.disabled = list.length > 0;
    problemLine.textContent = list.length > 0 && !busy ? list[0] : '';
    counter.textContent = `${noteLength(textInput.value)}/${NOTE_MAX}자`;
  }

  textInput.addEventListener('input', update);
  reasonInput.addEventListener('input', update);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (problems().length > 0) return;
    setNotice(formNotice, '');
    dialogText.textContent = textInput.value.trim();
    dialogReason.textContent = `사유: ${reasonInput.value.trim()}`;
    dialog.showModal();
  });

  dialogCancel.addEventListener('click', () => dialog.close());

  dialogSend.addEventListener('click', async () => {
    if (busy || problems().length > 0) return;
    dialog.close();
    const body = { text: textInput.value.trim(), reason: reasonInput.value.trim() };
    busy = true;
    update();
    try {
      // 쓰기 요청에는 ctx.signal을 넘기지 않는다: 화면을 떠나도 요청을 끊지 않아, 서버가 이미 넣은 메시지의 결과를 잃지 않는다.
      const result = await ctx.api.post(`/admin/api/conversations/${id}/notes`, body);
      if (ctx.signal.aborted) return;
      const failed = result.exitCode !== 0;
      resultHost.replaceChildren(
        h('h2', {}, failed ? `${SEND} — 실행하지 못했어요` : `${SEND} — 실행했어요`),
        h('pre', { class: failed ? 'warning' : null }, (result.lines ?? []).join('\n')),
      );
      resultHost.classList.toggle('failed', failed);
      resultHost.hidden = false;
      if (!failed) {
        textInput.value = '';
        reasonInput.value = '';
      }
      // 보낸 뒤 목록을 새로 읽는다(새 안내 줄이 보이게).
      await load();
    } catch (error) {
      if (error?.name === 'AbortError') return;
      if (error instanceof ApiError && error.isSessionRequired) return;
      if (ctx.signal.aborted) return;
      setNotice(formNotice, messageOf(error));
    } finally {
      busy = false;
      update();
    }
  });

  noteHost.append(resultHost, form);
  document.body.append(dialog);

  const opened = await load();
  // 읽기가 되는 방에서만 메시지 칸을 보여 준다(403이면 보낼 수도 없다).
  noteHost.hidden = !opened;
  update();

  // 화면을 떠나면 body에 붙인 대화 상자를 지운다.
  return () => {
    if (dialog.open) dialog.close();
    dialog.remove();
  };
}
