// 협업 상세(W5)의 명령 버튼과 명령 폼(설계 3.8·3.9, 4장 W5).
//
// - 버튼은 GET /admin/api/commands가 내려 준 목록으로만 그린다. 역할 검사는 서버가 하고, 웹은 목록에 없는 버튼을 그리지 않을 뿐이다.
// - 칸은 명령의 플래그 목록으로 만든다. 협업 id 칸은 이 화면의 협업으로 미리 채우고 고치지 못하게 한다(다른 협업을 건드리지 않게).
// - 쓰기 명령은 사유(5~500자) + "실행할까요?" 한 번 확인.
// - 돈 명령(needsStepUp)은 세 단계: (1) 같은 화면의 show 출력을 폼 위에 다시 보여 주고 (2) 대상 id 앞 8자를 직접 적고
//   (force-payout은 지급액을 두 번 적어 같아야 함) (3) 새 인증 코드를 적는다. 그 뒤 "되돌릴 수 없는 명령이에요" 대화 상자.
// 버튼 결정·실행 버튼 켜기 규칙은 아래 순수 함수로 두고 command-form.test.mjs가 Node에서 확인한다(DOM 없이 돈다).
import { ApiError } from './api.js';
import { h, setNotice } from './dom.js';

// 납품 이의로 멈춘 협업의 멈춤 사유(서버 money/settlements/job-keys.ts DELIVERY_DISPUTED_HALT_REASON과 같은 값).
export const DELIVERY_DISPUTED = 'DELIVERY_DISPUTED';

// 납품 이의 처리 명령과 두 버튼(설계 4장 W5 [제안] 문구 그대로).
const RESOLVE_DELIVERY = 'resolve-delivery';
const DELIVERY_BUTTONS = [
  { label: '납품 인정', decision: 'confirm' },
  { label: '납품 불인정·환급', decision: 'reject' },
];

// 일반 버튼으로 그리지 않는 명령.
// - resolve-delivery: 납품 이의 두 버튼으로만 연다(멈춤 사유가 납품 이의일 때만 뜻이 있다).
// - resolve-report: 신고 목록(W6)의 "처리 완료"가 연다. 협업 상세의 대상이 아니다.
// - clear-creator-text: 협업과 무관하고(크리에이터 사용자 id를 받는다) 그 id 전체가 웹 어디에도 보이지 않아 쓸 길이 없다
//   (Ruling A13). 서버 역할 표·명령 경로는 그대로라 CLI에서는 쓴다.
// - suspend-user·unsuspend-user: clear-creator-text와 같은 까닭(사용자 id 전체가 웹에 보이지 않는다). 협업 상세마다
//   "사용자 id를 직접 적는 버튼"이 그려지면 잘못 누르기 쉬워 CLI로만 쓴다(P2-7).
// - suspend-reported-user: 신고 목록(W6)의 사용자 신고 줄 "이용 정지"가 연다(신고 id를 받는다). 협업 상세의 대상이 아니다.
const NOT_GENERAL = new Set([
  RESOLVE_DELIVERY,
  'resolve-report',
  'clear-creator-text',
  'suspend-user',
  'suspend-reported-user',
  'unsuspend-user',
]);

// 설계 3.8 [제안] 문구 그대로.
export const MONEY_DIALOG = {
  title: '되돌릴 수 없는 명령이에요',
  body: '실행하면 돈이 바로 움직이고 되돌릴 수 없어요. 대상과 금액을 확인해 주세요.',
};
export const WRITE_DIALOG = { title: '실행할까요?', body: '' };
// 돈 명령인데 앞 8자를 다시 적을 id 칸이 없을 때 실행 버튼을 끈 채 보이는 줄 [제안]. 지금 돈 명령은 모두 id 칸이 있지만,
// 칸 없는 돈 명령이 생기면 대상 확인 단계를 건너뛰고 켜지는(fail-open) 대신 막는다(T10 Minor 1).
export const MONEY_TARGET_MISSING = '확인할 대상 칸이 없어 이 화면에서는 실행할 수 없어요.';
const RUN = '실행';
const CANCEL = '취소';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NON_NEGATIVE_INT = /^\d+$/;
const TOTP = /^\d{6}$/;
// 서버 RunCommandDto의 ONE_LINE_TEXT와 같은 규칙: 제어 문자·줄 구분자를 받지 않는다.
const ONE_LINE_TEXT = /^[^\u0000-\u001F\u007F-\u009F\u2028\u2029]*$/;

// 명령 목록과 멈춤 사유로 그릴 버튼을 정한다.
// general: 목록 순서대로 쓰기 명령(읽기 전용 show와 위 NOT_GENERAL은 뺀다). show는 지금 서버 목록에도 없다(전용 경로).
// delivery: 멈춤 사유가 납품 이의이고 목록에 resolve-delivery가 있을 때만 두 버튼.
export function decideCommandButtons(commands, haltedReason) {
  const list = Array.isArray(commands) ? commands : [];
  const general = list.filter((c) => !c.readOnly && !NOT_GENERAL.has(c.name));
  const resolveDelivery = list.find((c) => c.name === RESOLVE_DELIVERY);
  const delivery =
    haltedReason === DELIVERY_DISPUTED && resolveDelivery
      ? DELIVERY_BUTTONS.map((b) => ({ ...b, spec: resolveDelivery }))
      : [];
  return { general, delivery };
}

// 사유 검사(서버 RunCommandDto와 같은 규칙·문구). 문제가 없으면 null.
export function reasonProblem(reason) {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (text.length < 5 || text.length > 500) return '사유는 5자 이상 500자 이하로 적어 주세요.';
  if (!ONE_LINE_TEXT.test(text)) return '사유에는 줄바꿈이나 제어 문자를 쓸 수 없어요.';
  return null;
}

// 돈 명령의 대상 확인: 적은 글이 id의 앞 8자와 같은가(대소문자·앞뒤 공백은 보지 않는다).
export function targetMatches(typed, id) {
  const expected = String(id ?? '').slice(0, 8).toLowerCase();
  if (expected.length !== 8) return false;
  return String(typed ?? '').trim().toLowerCase() === expected;
}

// 돈 명령에서 앞 8자를 다시 적을 대상 칸: 협업 칸, 없으면(refund-payment) 첫 id 칸.
export function confirmTargetOf(spec) {
  const flag =
    spec.flags.find((f) => f.name === 'collaboration') ?? spec.flags.find((f) => f.kind === 'uuid');
  return flag ? { flag: flag.name, help: flag.help } : null;
}

// 지급액을 두 번 적어야 하는 명령(설계 3.8).
function needsAmountTwice(spec) {
  return spec.name === 'force-payout' && spec.flags.some((f) => f.name === 'amount');
}

function flagProblem(flag, raw) {
  const value = typeof raw === 'string' ? raw.trim() : raw === undefined || raw === null ? '' : String(raw);
  if (value === '') return flag.optional ? null : `${flag.help} 칸을 채워 주세요.`;
  if (flag.kind === 'uuid' && !UUID.test(value)) return `${flag.help} 형식을 확인해 주세요.`;
  if (flag.kind === 'int' && !(NON_NEGATIVE_INT.test(value) && Number.isSafeInteger(Number(value)))) {
    return `${flag.help} 칸에는 0 이상의 정수를 적어 주세요.`;
  }
  if (Array.isArray(flag.choices) && flag.choices.length > 0 && !flag.choices.includes(value)) {
    return `${flag.help} 칸에서 하나를 골라 주세요.`;
  }
  return null;
}

// 실행 버튼을 켤 수 없는 이유 목록. 비어 있으면 켠다.
// state: { values, reason, targetConfirm, amountConfirm, stepUpCode, busy }
export function formProblems(spec, state) {
  const problems = [];
  if (state.busy) problems.push('실행 중이에요.');
  const values = state.values ?? {};
  for (const flag of spec.flags) {
    const p = flagProblem(flag, values[flag.name]);
    if (p) problems.push(p);
  }
  if (!spec.readOnly) {
    const p = reasonProblem(state.reason);
    if (p) problems.push(p);
  }
  if (spec.needsStepUp) {
    const target = confirmTargetOf(spec);
    if (!target) {
      problems.push(MONEY_TARGET_MISSING);
    } else if (!targetMatches(state.targetConfirm, values[target.flag])) {
      problems.push(`${target.help} 앞 8자를 똑같이 적어 주세요.`);
    }
    if (needsAmountTwice(spec)) {
      const amount = String(values.amount ?? '').trim();
      if (amount === '' || String(state.amountConfirm ?? '').trim() !== amount) {
        problems.push('지급액을 두 번 똑같이 적어 주세요.');
      }
    }
    if (!TOTP.test(String(state.stepUpCode ?? '').trim())) problems.push('인증 코드는 숫자 6자리예요.');
  }
  return problems;
}

// 서버에 보낼 본문. int 칸은 숫자로, 비운 선택 칸은 빼고, 인증 코드는 돈 명령에만 싣는다(다른 명령에 실어 보내지 않는다).
export function buildRequestBody(spec, state) {
  const values = {};
  for (const flag of spec.flags) {
    const raw = state.values?.[flag.name];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (value === undefined || value === null || value === '') continue;
    values[flag.name] = flag.kind === 'int' ? Number(value) : String(value);
  }
  const body = { values };
  if (!spec.readOnly) body.reason = String(state.reason ?? '').trim();
  if (spec.needsStepUp) body.stepUpCode = String(state.stepUpCode ?? '').trim();
  return body;
}

// ---------- 화면(브라우저에서만) ----------

let fieldSeq = 0;
function fieldId() {
  fieldSeq += 1;
  return `command-field-${fieldSeq}`;
}

function field(labelText, control, hint) {
  const id = control.id || fieldId();
  control.id = id;
  return h(
    'div',
    { class: 'field' },
    h('label', { for: id }, labelText),
    control,
    hint ? h('span', { class: 'hint' }, hint) : null,
  );
}

// 명령 폼을 host에 그린다. 돌려주는 close()로 지운다.
// options: { host, spec, title, fixed: { 플래그: 값 }, showLines, api, signal, onBusy(bool), onResult(result), onClose() }
//   fixed: 미리 채우고 고치지 못하게 할 값(협업 id, 납품 이의의 decision).
//   onResult: 서버가 200으로 답하면 { spec, title, result: { exitCode, lines } }로 부른다(폼은 닫힌다).
export function openCommandForm(options) {
  const { host, spec, title, fixed = {}, showLines = [], api, signal, onBusy, onResult, onClose } = options;
  const money = Boolean(spec.needsStepUp);
  const state = { values: { ...fixed }, reason: '', targetConfirm: '', amountConfirm: '', stepUpCode: '', busy: false };

  const inputs = {};
  const flagFields = spec.flags.map((flag) => {
    const isFixed = Object.prototype.hasOwnProperty.call(fixed, flag.name);
    let control;
    if (Array.isArray(flag.choices) && flag.choices.length > 0 && !isFixed) {
      control = h(
        'select',
        { name: flag.name },
        h('option', { value: '' }, flag.optional ? '(비워 둠)' : '골라 주세요'),
        flag.choices.map((c) => h('option', { value: c }, c)),
      );
    } else {
      control = h('input', {
        name: flag.name,
        type: 'text',
        autocomplete: 'off',
        inputmode: flag.kind === 'int' ? 'numeric' : null,
        spellcheck: 'false',
        value: isFixed ? fixed[flag.name] : null,
        readonly: isFixed ? true : null,
      });
    }
    inputs[flag.name] = control;
    control.addEventListener('input', () => {
      state.values[flag.name] = control.value;
      update();
    });
    control.addEventListener('change', () => {
      state.values[flag.name] = control.value;
      update();
    });
    const hint = flag.optional ? '비워 두어도 돼요.' : null;
    return field(flag.help, control, hint);
  });

  const reasonInput = h('input', { name: 'reason', type: 'text', maxlength: '500', autocomplete: 'off' });
  reasonInput.addEventListener('input', () => {
    state.reason = reasonInput.value;
    update();
  });

  // 돈 명령의 확인 칸.
  const target = money ? confirmTargetOf(spec) : null;
  const targetInput = h('input', { name: 'target-confirm', type: 'text', maxlength: '8', autocomplete: 'off', spellcheck: 'false' });
  targetInput.addEventListener('input', () => {
    state.targetConfirm = targetInput.value;
    update();
  });
  const amountConfirmInput = h('input', { name: 'amount-confirm', type: 'text', inputmode: 'numeric', autocomplete: 'off' });
  amountConfirmInput.addEventListener('input', () => {
    state.amountConfirm = amountConfirmInput.value;
    update();
  });
  // 인증 코드는 주소·저장소에 두지 않고 요청 하나에만 쓴다. 요청이 끝나면 늘 비운다(같은 코드는 다시 쓸 수 없다).
  const codeInput = h('input', {
    name: 'step-up-code',
    type: 'text',
    inputmode: 'numeric',
    maxlength: '6',
    autocomplete: 'one-time-code',
    spellcheck: 'false',
  });
  codeInput.addEventListener('input', () => {
    state.stepUpCode = codeInput.value;
    update();
  });

  const notice = h('p', { class: 'notice', role: 'alert' });
  const problemLine = h('p', { class: 'hint command-problem' });
  const runButton = h('button', { type: 'submit', class: 'primary', disabled: true }, RUN);
  const closeButton = h('button', { type: 'button' }, '닫기');

  const form = h(
    'form',
    { class: 'command-form', method: 'post', novalidate: true },
    h('h2', {}, title ?? spec.name),
    h('p', { class: 'secondary' }, spec.summary),
    money
      ? h(
          'div',
          { class: 'command-preview' },
          h('h3', {}, '지금 상태'),
          h('pre', {}, showLines.join('\n')),
        )
      : null,
    flagFields,
    field('사유', reasonInput, '5~500자. 감사 기록에 남아요.'),
    money && target ? field(`${target.help} 앞 8자`, targetInput, '대상을 확인하려고 한 번 더 적어요.') : null,
    money && needsAmountTwice(spec) ? field('지급액 다시 입력', amountConfirmInput, '위 지급액과 같아야 해요.') : null,
    money ? field('인증 코드', codeInput, '인증 앱에 보이는 새 6자리') : null,
    notice,
    problemLine,
    h('div', { class: 'dialog-actions' }, closeButton, runButton),
  );

  // 확인 대화 상자. 돈 명령은 설계 3.8 문구, 그 밖의 쓰기 명령은 "실행할까요?" 한 번.
  const dialogText = money ? MONEY_DIALOG : WRITE_DIALOG;
  const summaryList = h('ul', { class: 'command-summary' });
  const dialogRun = h('button', { type: 'button', class: 'primary' }, RUN);
  const dialogCancel = h('button', { type: 'button', autofocus: true }, CANCEL);
  const dialog = h(
    'dialog',
    { class: 'command-dialog', 'aria-labelledby': 'command-dialog-title' },
    h('h2', { id: 'command-dialog-title' }, dialogText.title),
    dialogText.body ? h('p', {}, dialogText.body) : null,
    summaryList,
    h('div', { class: 'dialog-actions' }, dialogCancel, dialogRun),
  );

  function update() {
    const problems = formProblems(spec, state);
    runButton.disabled = problems.length > 0;
    problemLine.textContent = problems.length > 0 && !state.busy ? problems[0] : '';
    closeButton.disabled = state.busy;
  }

  function setBusy(busy) {
    state.busy = busy;
    dialogRun.disabled = busy;
    onBusy?.(busy);
    update();
  }

  function clearCode() {
    state.stepUpCode = '';
    codeInput.value = '';
  }

  function fillSummary() {
    const body = buildRequestBody(spec, state);
    summaryList.replaceChildren(
      h('li', {}, h('code', {}, spec.name)),
      ...Object.entries(body.values).map(([k, v]) => h('li', {}, `${k}: `, h('code', {}, String(v)))),
      h('li', {}, `사유: ${body.reason ?? ''}`),
    );
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (formProblems(spec, state).length > 0) return;
    setNotice(notice, '');
    fillSummary();
    dialog.showModal();
  });

  dialogCancel.addEventListener('click', () => dialog.close());

  dialogRun.addEventListener('click', async () => {
    if (state.busy || formProblems(spec, state).length > 0) return;
    dialog.close();
    const body = buildRequestBody(spec, state);
    setBusy(true);
    try {
      const result = await api.post(`/admin/api/commands/${encodeURIComponent(spec.name)}`, body, { signal });
      clearCode();
      close();
      onResult?.({ spec, title: title ?? spec.name, result });
    } catch (error) {
      if (error?.name === 'AbortError') return;
      clearCode();
      // 세션이 끝난 401이면 api.js가 로그인 화면으로 보내는 중이다.
      if (error instanceof ApiError && error.isSessionRequired) return;
      let message = error instanceof ApiError ? error.displayMessage : String(error?.message ?? error);
      // 인증 코드가 맞은 뒤의 400(명령 형식)은 그 코드를 이미 썼다. 같은 코드를 다시 넣지 않게 알린다.
      if (money && error instanceof ApiError && error.status === 400 && 'stepUpCode' in body) {
        message = `${message} 인증 코드는 한 번만 쓸 수 있어요. 다음 코드가 나오면 새로 넣어 주세요.`;
      }
      setNotice(notice, message);
      if (money) codeInput.focus();
    } finally {
      if (state.busy) setBusy(false);
    }
  });

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    form.remove();
    onClose?.();
  }
  closeButton.addEventListener('click', () => {
    if (!state.busy) close();
  });

  host.replaceChildren(form);
  document.body.append(dialog);
  update();
  const first = flagFields.length > 0 ? form.querySelector('input:not([readonly]), select') : null;
  (first ?? reasonInput).focus();
  return { close, isBusy: () => state.busy };
}
