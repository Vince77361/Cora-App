// 관리자 웹 공통 틀: 세션 확인, 위쪽 메뉴, 로그인한 사람 이름·역할, 로그아웃, 해시 라우팅.
//
// 화면(view) 붙이는 법 — 뒤 작업(10·11)은 라우팅 코드를 고치지 않고 아래 ROUTES 표의 view 칸만 채운다.
//   1) api/admin-web/views/<이름>.js를 만들고 render를 내보낸다:
//        export async function render(container, ctx) { ... }
//      - container: 비어 있는 <main>. 화면 조각을 붙인다(dom.js의 h()로 만들고 글은 텍스트로만 넣는다).
//      - ctx.params: 경로의 잡힌 값 배열(예: #/collaborations/<id> → [id]).
//      - ctx.query: 해시의 ? 뒤(URLSearchParams). 예: #/collaborations?stage=HALTED → ctx.query.get('stage').
//        경로를 맞출 때는 ? 앞만 본다. 거름·커서를 주소에 두려면 ctx.navigate('#/collaborations?' + params)로 간다.
//      - ctx.me: { login, displayName, role } — 로그인한 운영자.
//      - ctx.can(role): 역할이 role 이상이면 true('VIEWER' < 'OPERATOR' < 'ADMIN'). 버튼 숨김용일 뿐이고 서버가 다시 검사한다.
//      - ctx.api: api.js의 api(get·post·del). 요청에 { signal: ctx.signal }을 넘기면 화면을 떠날 때 끊긴다.
//      - ctx.signal: 다른 화면으로 가면 abort되는 AbortSignal.
//      - ctx.navigate(hash): 다른 화면으로 간다(예: ctx.navigate('#/collaborations/<id>')).
//      - ctx.refresh(): 지금 화면을 다시 그린다(명령 실행 뒤 등).
//      - ctx.setTitle(text): 탭 제목 앞부분을 바꾼다.
//      render가 함수를 돌려주면 화면을 떠날 때 그 함수를 부른다(정리용).
//      render가 던진 오류는 틀이 받아 문구를 보여 준다(세션이 끝난 401이면 api.js가 로그인 화면으로 보낸다).
//   2) ROUTES의 해당 줄 view를 './views/<이름>.js'로 바꾼다. view가 null인 줄은 "준비 중" 화면이다.
import { api, ApiError } from './api.js';
import { clear, h, setNotice } from './dom.js';

const UUID = '([0-9a-fA-F-]{36})';

// menu: 위쪽 메뉴에서 켜 둘 항목. title: 탭 제목 기본값.
export const ROUTES = [
  { pattern: /^\/todo$/, menu: 'todo', title: '처리할 일', view: './views/todo.js' },
  { pattern: /^\/collaborations$/, menu: 'collaborations', title: '협업', view: './views/collaborations.js' },
  {
    pattern: new RegExp(`^/collaborations/${UUID}$`),
    menu: 'collaborations',
    title: '협업',
    view: './views/collaboration.js',
  },
  { pattern: /^\/reports$/, menu: 'reports', title: '신고', view: './views/reports.js' },
  {
    pattern: new RegExp(`^/conversations/${UUID}$`),
    menu: 'reports',
    title: '대화 보기',
    view: './views/conversation.js',
  },
  { pattern: /^\/audit$/, menu: 'audit', title: '감사 기록', view: './views/audit.js' },
];

const DEFAULT_HASH = '#/todo';
const ROLE_RANK = { VIEWER: 1, OPERATOR: 2, ADMIN: 3 };
const APP_TITLE = 'Cora 관리자';
const NOT_READY = '준비 중이에요.';
const NOT_FOUND = '없는 화면이에요.';

const shell = document.getElementById('shell');
const view = document.getElementById('view');
const status = document.getElementById('shell-status');
const logoutButton = document.getElementById('logout');

let me = null;
// 지금 화면의 정리 함수와 요청 취소기. 화면이 바뀌면 앞 화면의 늦은 응답이 새 화면을 덮지 않게 끊는다.
let current = { controller: null, cleanup: null, seq: 0 };

// 해시를 경로와 쿼리로 나눠 맞는 줄을 찾는다. 쿼리는 경로 맞추기에 쓰지 않는다.
export function matchRoute(hash) {
  const raw = hash.replace(/^#/, '');
  const mark = raw.indexOf('?');
  const path = mark === -1 ? raw : raw.slice(0, mark);
  const query = new URLSearchParams(mark === -1 ? '' : raw.slice(mark + 1));
  for (const route of ROUTES) {
    const m = route.pattern.exec(path);
    if (m) return { route, params: m.slice(1), query };
  }
  return null;
}

// 화면 정리 함수를 부른다. 정리가 실패해도 다음 화면은 그린다.
function runCleanup(cleanup) {
  if (typeof cleanup !== 'function') return;
  try {
    cleanup();
  } catch {
    // 정리 실패는 화면에 띄우지 않는다(이미 떠난 화면의 일이다).
  }
}

function can(role) {
  return (ROLE_RANK[me?.role] ?? 0) >= (ROLE_RANK[role] ?? Infinity);
}

function setTitle(text) {
  document.title = text ? `${text} · ${APP_TITLE}` : APP_TITLE;
}

function markMenu(menu) {
  for (const link of document.querySelectorAll('.shell-nav a')) {
    if (link.dataset.menu === menu) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function leaveCurrent() {
  current.controller?.abort();
  runCleanup(current.cleanup);
  current = { controller: null, cleanup: null, seq: current.seq + 1 };
}

async function renderRoute() {
  if (window.location.hash === '' || window.location.hash === '#/' || window.location.hash === '#') {
    window.location.replace(DEFAULT_HASH);
    return;
  }
  leaveCurrent();
  const seq = current.seq;
  const controller = new AbortController();
  current.controller = controller;
  setNotice(status, '');
  clear(view);

  const matched = matchRoute(window.location.hash);
  markMenu(matched?.route.menu ?? null);
  if (matched === null) {
    setTitle('');
    view.append(h('p', { class: 'secondary' }, NOT_FOUND));
    return;
  }
  const { route, params, query } = matched;
  setTitle(route.title);
  if (route.view === null) {
    view.append(h('h1', {}, route.title), h('p', { class: 'secondary' }, NOT_READY));
    return;
  }

  const ctx = {
    params,
    query,
    me,
    can,
    api,
    signal: controller.signal,
    navigate: (hash) => {
      window.location.hash = hash;
    },
    refresh: () => void renderRoute(),
    setTitle,
  };
  try {
    const module = await import(route.view);
    if (seq !== current.seq) return;
    const cleanup = await module.render(view, ctx);
    if (seq !== current.seq) {
      // 그리는 사이 다른 화면으로 갔다. 늦게 끝난 이 화면의 정리도 같은 방식으로 감싼다.
      runCleanup(cleanup);
      return;
    }
    current.cleanup = cleanup ?? null;
  } catch (error) {
    if (seq !== current.seq || error?.name === 'AbortError') return;
    // 세션이 끝난 401이면 api.js가 이미 로그인 화면으로 보내는 중이다.
    if (error instanceof ApiError && error.isSessionRequired) return;
    setNotice(status, error instanceof ApiError ? error.displayMessage : String(error?.message ?? error));
  }
}

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await api.del('/admin/api/session', { redirectOnSessionLoss: false });
  } catch (error) {
    // 이미 끝난 세션(401)이면 로그아웃된 것과 같다. 그 밖의 실패는 쿠키가 남았을 수 있어 알린다.
    if (!(error instanceof ApiError && error.status === 401)) {
      setNotice(status, error instanceof ApiError ? error.displayMessage : String(error?.message ?? error));
      logoutButton.disabled = false;
      return;
    }
  }
  window.location.replace('./login.html');
});

async function start() {
  try {
    // 세션이 없으면 api.js가 로그인 화면으로 보낸다(틀은 계속 숨겨 둔다).
    me = await api.get('/admin/api/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    // 세션 확인 자체가 실패하면(서버 꺼짐 등) 틀 없이 문구만 보여 준다.
    document.body.append(
      h('main', { class: 'auth-page' }, h('p', { class: 'notice', role: 'alert' }, error instanceof ApiError ? error.displayMessage : String(error?.message ?? error))),
    );
    return;
  }
  document.getElementById('me-name').textContent = `${me.displayName} (${me.login})`;
  document.getElementById('me-role').textContent = me.role;
  shell.hidden = false;
  window.addEventListener('hashchange', () => void renderRoute());
  await renderRoute();
}

void start();
