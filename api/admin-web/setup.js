// W2 처음 설정 화면의 동작(설계 3.3).
// 설정 코드와 TOTP 키는 이 페이지의 메모리에만 둔다(주소·저장소에 넣지 않는다). 새로 고치면 처음부터 다시 한다.
import { api } from './api.js';
import { setNotice } from './dom.js';

// 서버 검사(admin-fields.ts AdminNewPasswordField)와 같은 길이·문구. 서버도 다시 검사한다.
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;
const PASSWORD_TOO_SHORT = '암호는 12자 이상이어야 해요.';
const PASSWORD_TOO_LONG = '암호는 128자까지예요.';
const PASSWORD_MISMATCH = '두 암호가 같지 않아요.';
const COPIED = '복사했어요.';
const COPY_FAILED = '복사하지 못했어요. 키를 직접 옮겨 적어 주세요.';

const $ = (id) => document.getElementById(id);
const errorBox = $('setup-error');
const startForm = $('setup-start-form');
const finishForm = $('setup-finish-form');
const loginInput = $('setup-login');
const setupCodeInput = $('setup-code');
const secretEl = $('setup-secret');
const copyStatus = $('setup-copy-status');
const passwordInput = $('setup-password');
const passwordAgainInput = $('setup-password-again');
const firstCodeInput = $('setup-first-code');

// 첫 단계에서 받은 값. 둘째 단계 요청에 다시 보낸다.
let pending = null;

async function submitting(button, work) {
  setNotice(errorBox, '');
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    setNotice(errorBox, error.displayMessage ?? String(error.message));
  } finally {
    button.disabled = false;
  }
}

startForm.addEventListener('submit', (event) => {
  event.preventDefault();
  void submitting($('setup-start-submit'), async () => {
    const login = loginInput.value.trim().toLowerCase();
    const setupCode = setupCodeInput.value.trim().toUpperCase();
    const { totpSecret } = await api.post(
      '/admin/api/setup/start',
      { login, setupCode },
      { redirectOnSessionLoss: false },
    );
    pending = { login, setupCode };
    // 설정 코드 칸을 비워 화면에 남기지 않는다.
    setupCodeInput.value = '';
    secretEl.textContent = totpSecret;
    $('setup-finish-login').value = login;
    startForm.hidden = true;
    finishForm.hidden = false;
    passwordInput.focus();
  });
});

$('setup-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(secretEl.textContent ?? '');
    copyStatus.textContent = COPIED;
  } catch {
    // 클립보드 권한이 없으면 키를 선택해 둬서 직접 복사할 수 있게 한다.
    const range = document.createRange();
    range.selectNodeContents(secretEl);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    copyStatus.textContent = COPY_FAILED;
  }
});

function passwordProblem(password, again) {
  if (password.length < PASSWORD_MIN) return PASSWORD_TOO_SHORT;
  if (password.length > PASSWORD_MAX) return PASSWORD_TOO_LONG;
  if (password !== again) return PASSWORD_MISMATCH;
  return null;
}

finishForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (pending === null) return;
  const password = passwordInput.value;
  const problem = passwordProblem(password, passwordAgainInput.value);
  if (problem !== null) {
    setNotice(errorBox, problem);
    passwordInput.focus();
    return;
  }
  void submitting($('setup-finish-submit'), async () => {
    try {
      await api.post(
        '/admin/api/setup/finish',
        { ...pending, password, code: firstCodeInput.value.trim() },
        { redirectOnSessionLoss: false },
      );
    } catch (error) {
      // 코드는 한 번 쓰면 다시 못 쓰므로 비워 새 코드를 받게 한다.
      firstCodeInput.value = '';
      throw error;
    }
    // 설정이 끝나면 키·코드·암호를 화면과 메모리에서 지운다. 세션은 만들지 않으므로 로그인 화면에서 다시 들어온다.
    pending = null;
    secretEl.textContent = '';
    passwordInput.value = '';
    passwordAgainInput.value = '';
    firstCodeInput.value = '';
    finishForm.hidden = true;
    $('setup-links').hidden = true;
    $('setup-done').hidden = false;
  });
});
