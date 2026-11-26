// W1 로그인 화면의 동작(설계 3.2).
// 실패 응답은 아이디가 없든 암호·코드가 틀리든 잠겼든 서버가 같은 문구로 준다. 그 문구를 그대로 보여 준다.
import { api, takeReturnHash } from './api.js';
import { setNotice } from './dom.js';

const form = document.getElementById('login-form');
const loginInput = document.getElementById('login-id');
const passwordInput = document.getElementById('login-password');
const codeInput = document.getElementById('login-code');
const submit = document.getElementById('login-submit');
const errorBox = document.getElementById('login-error');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setNotice(errorBox, '');
  submit.disabled = true;
  try {
    await api.post(
      '/admin/api/session',
      {
        login: loginInput.value,
        password: passwordInput.value,
        code: codeInput.value.trim(),
      },
      // 이 화면의 401은 입력이 틀렸다는 뜻이다. 로그인 화면으로 다시 보내지 않는다.
      { redirectOnSessionLoss: false },
    );
    // 세션이 끝나 왔다면 보던 화면으로 돌아간다. 아니면 첫 화면(처리할 일).
    window.location.replace(`./${takeReturnHash()}`);
  } catch (error) {
    // 코드는 한 번 쓰면 다시 못 쓰므로(재사용 방지) 틀렸을 때 비워 새 코드를 받게 한다. 암호도 남기지 않는다.
    passwordInput.value = '';
    codeInput.value = '';
    setNotice(errorBox, error.displayMessage ?? String(error.message));
    passwordInput.focus();
  } finally {
    submit.disabled = false;
  }
});
