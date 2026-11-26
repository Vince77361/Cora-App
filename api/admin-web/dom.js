// 화면 조각을 만드는 작은 도우미. 관리자 웹은 대화 글·신고 글 같은 사용자 글을 보여 주므로
// 글은 언제나 텍스트 노드(textContent)로만 넣는다. HTML 문자열을 해석해 넣는 길은 두지 않는다.

// h('a', { href: '#/todo', class: 'x' }, '처리할 일', child) 처럼 쓴다.
// props: class·text·hidden·disabled·value·type과 그 밖의 속성 이름(setAttribute).
// 자식: 문자열·숫자는 텍스트 노드, Node는 그대로, null·undefined·false는 건너뜀, 배열은 펼침.
// on으로 시작하는 속성(onclick 등)은 받지 않는다: 이벤트는 addEventListener로만 단다(CSP가 인라인 처리기를 막는다).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (/^on/i.test(name) || name === 'style') {
      throw new Error(`속성 ${name}은 쓸 수 없어요. addEventListener나 class를 쓰세요.`);
    }
    if (name === 'class') el.className = String(value);
    else if (name === 'text') el.textContent = String(value);
    else if (name === 'hidden' || name === 'disabled') el[name] = Boolean(value);
    else if (name === 'value') el.value = String(value);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  append(el, children);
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
