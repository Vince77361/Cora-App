// 가게 페이지 HTML에서 읽는 것은 Open Graph 제목·설명과 <title>뿐이다(설계 3.3, 경우 2).
// HTML을 해석·실행하지 않고 글자로만 훑는다. 입력은 최대 1MB라 한 번 훑는 선형 시간이면 충분하다.
export type PageMeta = {
  ogTitle: string | null;
  ogDescription: string | null;
  // og:title이 없을 때 이름 후보로만 쓴다.
  pageTitle: string | null;
};

// 따옴표 안의 '>'에서 태그가 끝났다고 오해하지 않도록 따옴표를 따라가며 태그 끝을 찾는다. 닫히지 않으면 -1.
function findTagEnd(html: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < html.length; i++) {
    const ch = html[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

// 이름(=값)? 꼴의 속성. 따옴표 없는 값은 브라우저처럼 공백·'>' 전까지 읽는다.
const ATTR_RE =
  /([^\s"'=<>/`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,6}));/g,
    (whole, dec: string | undefined, hex: string | undefined, name: string) => {
      if (dec !== undefined || hex !== undefined) {
        const code = dec !== undefined ? Number(dec) : parseInt(hex!, 16);
        return code > 0 &&
          code <= 0x10ffff &&
          !(code >= 0xd800 && code <= 0xdfff)
          ? String.fromCodePoint(code)
          : ' ';
      }
      return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
    },
  );
}

// 화면과 DB로 가는 글이라 제어 문자를 지우고 공백을 하나로 줄인다. 비면 null.
export function cleanText(value: string): string | null {
  const text = decodeEntities(value)
    // 제어 문자(\u0000-\u001f, \u007f-\u009f)는 공백으로 바꾼다. 줄 구분 문자(\u2028·\u2029)는 아래 \s가 함께 처리한다.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' ? null : text;
}

export function readPageMeta(html: string): PageMeta {
  // 메타 태그는 <head>에 있다. 닫는 태그가 있으면 거기까지만 본다(본문의 가짜 메타 태그를 읽지 않는다).
  const headEnd = /<\/head\s*>/i.exec(html)?.index;
  const head = headEnd === undefined ? html : html.slice(0, headEnd);

  const found = new Map<string, string>();
  const metaOpen = /<meta(?=[\s/>])/gi;
  let from = 0;
  for (;;) {
    metaOpen.lastIndex = from;
    const start = metaOpen.exec(head)?.index ?? -1;
    if (start < 0) break;
    const end = findTagEnd(head, start + 5);
    if (end < 0) break;
    from = end + 1;
    let key: string | undefined;
    let content: string | undefined;
    for (const match of head.slice(start + 5, end).matchAll(ATTR_RE)) {
      const name = match[1].toLowerCase();
      const value = match[2] ?? match[3] ?? match[4];
      if (value === undefined) continue;
      // Open Graph는 property가 표준이지만 name으로 적은 페이지도 있다.
      if (name === 'property' || name === 'name') key ??= value.toLowerCase();
      else if (name === 'content') content ??= value;
    }
    if (
      (key === 'og:title' || key === 'og:description') &&
      content !== undefined &&
      !found.has(key)
    ) {
      found.set(key, content);
    }
  }

  const titleMatch = /<title(?:\s[^>]*)?>([^<]{0,2000})<\/title\s*>/i.exec(
    head,
  );
  return {
    ogTitle: cleanText(found.get('og:title') ?? ''),
    ogDescription: cleanText(found.get('og:description') ?? ''),
    pageTitle: cleanText(titleMatch?.[1] ?? ''),
  };
}
