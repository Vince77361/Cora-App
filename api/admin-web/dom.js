// 화면 조각을 만드는 작은 도우미. 관리자 웹은 대화 글·신고 글 같은 사용자 글을 보여 주므로
// 글은 언제나 텍스트 노드(textContent)로만 넣는다. HTML 문자열을 해석해 넣는 길은 두지 않는다.

// 주소를 담는 속성. 사용자 글에서 온 주소가 javascript: 같은 것으로 새지 않게 같은 화면 안(#, ./, /admin/)과 https:만 받는다.
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster']);
const SAFE_URL_PREFIXES = ['#', './', '/admin/', 'https:'];

// 속성 하나를 넣어도 되는지 본다. 안 되면 던진다(조용히 빼면 화면이 이상해져도 원인을 모른다).
// - on으로 시작하는 속성(onclick 등)과 style: 이벤트는 addEventListener, 모양은 class로만(CSP가 인라인 처리기를 막는다).
// - srcdoc: 값이 HTML로 해석된다.
// - 주소 속성: 위 접두사로 시작할 때만.
export function checkAttribute(name, value) {
  const key = String(name).toLowerCase();
  if (key.startsWith('on') || key === 'style') {
    throw new Error(`속성 ${name}은 쓸 수 없어요. addEventListener나 class를 쓰세요.`);
  }
  if (key === 'srcdoc') {
    throw new Error('속성 srcdoc은 HTML로 해석되어 쓸 수 없어요.');
  }
  if (URL_ATTRIBUTES.has(key)) {
    const url = String(value);
    if (!SAFE_URL_PREFIXES.some((prefix) => url.startsWith(prefix))) {
      throw new Error(`속성 ${name}에는 #, ./, /admin/, https: 로 시작하는 주소만 넣을 수 있어요.`);
    }
  }
}

// h('a', { href: '#/todo', class: 'x' }, '처리할 일', child) 처럼 쓴다.
// props: class·text·hidden·disabled·value와 그 밖의 속성 이름(setAttribute, checkAttribute로 먼저 검사).
// 자식: 문자열·숫자는 텍스트 노드, Node는 그대로, null·undefined·false는 건너뜀, 배열은 펼침.
// value는 자식을 붙인 뒤에 넣는다: <select>는 고를 <option>이 있어야 값이 걸린다.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  let value;
  for (const [name, raw] of Object.entries(props ?? {})) {
    if (raw === undefined || raw === null || raw === false) continue;
    checkAttribute(name, raw);
    if (name === 'class') el.className = String(raw);
    else if (name === 'text') el.textContent = String(raw);
    else if (name === 'hidden' || name === 'disabled') el[name] = Boolean(raw);
    else if (name === 'value') value = String(raw);
    else el.setAttribute(name, raw === true ? '' : String(raw));
  }
  append(el, children);
  if (value !== undefined) el.value = value;
  return el;
}

function append(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

// 안쪽을 모두 비운다.
export function clear(el) {
  el.replaceChildren();
}

// 오류·안내 문구 칸에 글을 넣는다(빈 글이면 칸이 숨는다. style.css .notice:empty).
export function setNotice(el, message) {
  el.textContent = message ?? '';
}
