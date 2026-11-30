import { BlogFeedError } from './blog-feed.port';

export type NaverRssItem = {
  title: string;
  link: string;
  pubDate: string | null;
  descriptionHtml: string;
};

export type NaverRss = {
  channelDescription: string;
  items: NaverRssItem[];
};

type ItemField = 'title' | 'link' | 'pubDate' | 'description';
const ITEM_FIELDS: ReadonlySet<string> = new Set<ItemField>([
  'title',
  'link',
  'pubDate',
  'description',
]);

// 네이버 블로그 RSS 2.0에서 필요한 곳(channel/description, item/title·link·pubDate·description)만 읽는
// 최소 파서(설계 Ruling 26, 새 패키지 없음). 입력은 고정 호스트 하나라 모양이 좁다.
// - DOCTYPE·ENTITY 선언이 있으면 읽지 않는다(엔티티 확장·XXE 차단). 풀어 주는 것은 CDATA, 기본 다섯 엔티티, 숫자 엔티티뿐이다.
// - 루트가 rss가 아니거나 channel이 없거나 태그 짝이 어긋나면 invalid다.
// - item은 limit개에서 멈추고 나머지는 읽지 않는다.
export function parseNaverRss(xml: string, limit = 20): NaverRss {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new BlogFeedError('invalid');

  const stack: string[] = [];
  let sawRoot = false;
  let sawChannel = false;
  let stoppedEarly = false;
  let channelDescription = '';
  const items: Record<ItemField, string>[] = [];

  const appendText = (text: string) => {
    if (text === '') return;
    if (
      stack.length === 3 &&
      stack[1] === 'channel' &&
      stack[2] === 'description'
    ) {
      channelDescription += text;
    } else if (
      stack.length === 4 &&
      stack[1] === 'channel' &&
      stack[2] === 'item' &&
      ITEM_FIELDS.has(stack[3])
    ) {
      items[items.length - 1][stack[3] as ItemField] += text;
    }
  };

  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) {
      appendText(decodeXmlEntities(xml.slice(i)));
      break;
    }
    if (lt > i) appendText(decodeXmlEntities(xml.slice(i, lt)));

    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end < 0) throw new BlogFeedError('invalid');
      // CDATA 안은 원문 그대로다(엔티티를 풀지 않는다).
      appendText(xml.slice(lt + 9, end));
      i = end + 3;
      continue;
    }
    if (xml.startsWith('<!--', lt)) {
      i = skipPast(xml, '-->', lt + 4);
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      i = skipPast(xml, '?>', lt + 2);
      continue;
    }
    // 그 밖의 <!...> 선언은 이 문서에 있을 이유가 없다.
    if (xml.startsWith('<!', lt)) throw new BlogFeedError('invalid');

    const end = findTagEnd(xml, lt + 1);
    if (end < 0) throw new BlogFeedError('invalid');
    const inner = xml.slice(lt + 1, end);
    i = end + 1;

    if (inner.startsWith('/')) {
      if (stack.pop() !== inner.slice(1).trim()) {
        throw new BlogFeedError('invalid');
      }
      continue;
    }

    const name = /^[^\s/>]+/.exec(inner)?.[0];
    if (name === undefined) throw new BlogFeedError('invalid');
    if (stack.length === 0) {
      // 루트는 하나뿐이고 rss여야 한다.
      if (sawRoot || name !== 'rss') throw new BlogFeedError('invalid');
      sawRoot = true;
    }
    if (stack.length === 1 && name === 'channel') sawChannel = true;
    if (stack.length === 2 && stack[1] === 'channel' && name === 'item') {
      if (items.length >= limit) {
        stoppedEarly = true;
        break;
      }
      items.push({ title: '', link: '', pubDate: '', description: '' });
    }
    if (!inner.endsWith('/')) stack.push(name);
  }

  if (!sawRoot || !sawChannel) throw new BlogFeedError('invalid');
  // 끝까지 읽었는데 닫히지 않은 태그가 남았다면 중간에 잘린 문서다.
  if (!stoppedEarly && stack.length !== 0) throw new BlogFeedError('invalid');

  return {
    channelDescription: channelDescription.trim(),
    items: items.map((item) => ({
      title: item.title.trim(),
      link: item.link.trim(),
      pubDate: item.pubDate.trim() === '' ? null : item.pubDate.trim(),
      descriptionHtml: item.description.trim(),
    })),
  };
}

// 기본 다섯 엔티티와 숫자 엔티티만 한 번에 푼다(한 번만: &amp;lt;는 &lt;로 남는다).
// 그 밖의 이름(&nbsp; 등)과 범위를 벗어난 숫자는 글자 그대로 둔다.
export function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (whole, body: string) => {
      switch (body) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
      }
      const code =
        body.charAt(1) === 'x'
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      const valid =
        Number.isSafeInteger(code) &&
        code > 0 &&
        code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : whole;
    },
  );
}

// 태그를 닫는 '>'의 위치. 따옴표 안의 '>'는 속성 값이라 건너뛴다. 없으면 -1.
export function findTagEnd(text: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < text.length; i += 1) {
    const ch = text.charAt(i);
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

function skipPast(xml: string, terminator: string, from: number): number {
  const end = xml.indexOf(terminator, from);
  if (end < 0) throw new BlogFeedError('invalid');
  return end + terminator.length;
}
