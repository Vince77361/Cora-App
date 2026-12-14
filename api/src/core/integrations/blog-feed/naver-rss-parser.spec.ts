import { BlogFeedError } from './blog-feed.port';
import { parseNaverRss } from './naver-rss-parser';

function rss(items: string, channelExtra = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>견본 블로그</title>
    <link>https://blog.naver.com/sample_blog</link>
    <image>
      <url>https://blogpfthumb-phinf.pstatic.net/profile.png</url>
      <title>이미지 제목</title>
      <description>이미지 설명은 채널 설명이 아니다</description>
    </image>
    <description>채널 소개글</description>
    ${channelExtra}
    ${items}
  </channel>
</rss>`;
}

function item(n: number): string {
  return `<item>
    <author>sample_blog</author>
    <category>일상</category>
    <title>글 ${n}</title>
    <link>https://blog.naver.com/sample_blog/22300000000${n}</link>
    <guid>https://blog.naver.com/sample_blog/22300000000${n}</guid>
    <description>본문 ${n}</description>
    <pubDate>Tue, 24 Nov 2026 10:00:00 +0900</pubDate>
  </item>`;
}

function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('parseNaverRss', () => {
  it('reads the channel description and up to twenty items', () => {
    const xml = rss(
      Array.from({ length: 25 }, (_, i) => item(i + 1)).join('\n'),
    );
    const feed = parseNaverRss(xml);

    expect(feed.channelDescription).toBe('채널 소개글');
    expect(feed.items).toHaveLength(20);
    expect(feed.items[0]).toEqual({
      title: '글 1',
      link: 'https://blog.naver.com/sample_blog/223000000001',
      pubDate: 'Tue, 24 Nov 2026 10:00:00 +0900',
      descriptionHtml: '본문 1',
    });
    expect(feed.items[19].title).toBe('글 20');
    // 한도를 더 작게 주면 그만큼에서 멈춘다.
    expect(parseNaverRss(xml, 3).items).toHaveLength(3);
  });

  it('returns a null pubDate and empty fields when they are missing', () => {
    const feed = parseNaverRss(rss('<item><title>제목만</title></item>'));
    expect(feed.items).toEqual([
      { title: '제목만', link: '', pubDate: null, descriptionHtml: '' },
    ]);
  });

  it('unwraps cdata and decodes basic and numeric entities', () => {
    const xml = rss(
      `<item>
        <title><![CDATA[칼국수 & <맛집>]]></title>
        <link>https://blog.naver.com/sample_blog/223000000001?a=1&amp;b=2</link>
        <description><![CDATA[<p>본문 &amp; 그대로</p><img src="https://blogthumb.pstatic.net/a.jpg?type=w2">]]></description>
        <pubDate>Tue, 24 Nov 2026 10:00:00 +0900</pubDate>
      </item>
      <item>
        <title>&lt;b&gt;굵게&lt;/b&gt; &quot;따옴&quot; &apos;홑&apos; &#54620;&#xAE00; &amp;lt;</title>
        <description>&lt;img src=&quot;https://blogthumb.pstatic.net/b.jpg&quot;&gt;</description>
      </item>`,
      '',
    ).replace(
      '<description>채널 소개글</description>',
      '<description><![CDATA[소개 CORA-1234 ]]>&amp; 더보기</description>',
    );
    const feed = parseNaverRss(xml);

    expect(feed.channelDescription).toBe('소개 CORA-1234 & 더보기');
    expect(feed.items[0].title).toBe('칼국수 & <맛집>');
    expect(feed.items[0].link).toBe(
      'https://blog.naver.com/sample_blog/223000000001?a=1&b=2',
    );
    // CDATA 안은 엔티티를 풀지 않는다(그대로가 원문이다).
    expect(feed.items[0].descriptionHtml).toBe(
      '<p>본문 &amp; 그대로</p><img src="https://blogthumb.pstatic.net/a.jpg?type=w2">',
    );
    // 한 번만 푼다: &amp;lt;는 &lt;가 되고 <가 되지 않는다.
    expect(feed.items[1].title).toBe('<b>굵게</b> "따옴" \'홑\' 한글 &lt;');
    expect(feed.items[1].descriptionHtml).toBe(
      '<img src="https://blogthumb.pstatic.net/b.jpg">',
    );
  });

  it('rejects a document with a doctype or entity declaration', () => {
    const withDoctype = `<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY x "y">]>${rss(item(1)).replace(/^<\?xml[^>]*>/, '')}`;
    const withEntityOnly = rss(item(1)).replace(
      '<channel>',
      '<channel><!ENTITY boom "boom">',
    );
    const lowerCase = `<!doctype rss>${rss(item(1)).replace(/^<\?xml[^>]*>/, '')}`;

    for (const xml of [withDoctype, withEntityOnly, lowerCase]) {
      const err = errorOf(() => parseNaverRss(xml));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as BlogFeedError).kind).toBe('invalid');
    }
  });

  it('rejects a document that is not rss', () => {
    const cases = [
      '<html><body>블로그 없음</body></html>',
      '<feed><entry></entry></feed>',
      // rss인데 channel이 없다.
      '<rss version="2.0"><item><title>x</title></item></rss>',
      '',
      '그냥 글자',
      // 닫히지 않은 문서(중간에 잘림).
      '<rss><channel><description>소개',
      // 닫히지 않은 CDATA.
      '<rss><channel><description><![CDATA[소개</description></channel></rss>',
      // 짝이 맞지 않는 닫는 태그.
      '<rss><channel><title>x</channel></title></rss>',
    ];
    for (const xml of cases) {
      const err = errorOf(() => parseNaverRss(xml));
      expect(err).toBeInstanceOf(BlogFeedError);
      expect((err as BlogFeedError).kind).toBe('invalid');
    }
  });

  it('skips comments, processing instructions and namespaced elements', () => {
    const xml = rss(
      `<!-- 주석 <item><title>가짜</title></item> -->
      <item><dc:creator>누군가</dc:creator><title>진짜</title><tag attr="a > b"/></item>`,
    );
    const feed = parseNaverRss(xml);
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0].title).toBe('진짜');
  });
});

describe('parseNaverRss for whole feeds and tistory', () => {
  const TISTORY_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>티스토리 블로그</title>
<link>https://myblog.tistory.com/</link>
<description>티스토리 소개</description>
<language>ko</language>
<generator>TISTORY</generator>
<image><url>https://t1.daumcdn.net/a.png</url><title>이미지</title><link>https://myblog.tistory.com/</link></image>
<item>
<title>첫 글</title>
<link>https://myblog.tistory.com/12</link>
<description>&lt;p&gt;본문 &lt;a href="https://cora.example/t/AbC123xYz9"&gt;링크&lt;/a&gt;&lt;/p&gt;</description>
<category>일상</category>
<author>myblog</author>
<guid isPermaLink="true">https://myblog.tistory.com/12</guid>
<comments>https://myblog.tistory.com/12#entry12comment</comments>
<enclosure url="https://t1.daumcdn.net/b.jpg" length="123" type="image/jpeg"/>
<pubDate>Tue, 15 Dec 2026 09:00:00 +0900</pubDate>
</item>
<item>
<title>둘째 글</title>
<link>https://myblog.tistory.com/entry/hello-world</link>
<description><![CDATA[<p>CDATA 본문</p>]]></description>
<pubDate>Mon, 14 Dec 2026 09:00:00 +0900</pubDate>
</item>
</channel>
</rss>`;

  it('reads a tistory rss 2.0 feed including its extra tags', () => {
    const feed = parseNaverRss(TISTORY_RSS, 200);

    expect(feed.channelDescription).toBe('티스토리 소개');
    expect(feed.items).toEqual([
      {
        title: '첫 글',
        link: 'https://myblog.tistory.com/12',
        pubDate: 'Tue, 15 Dec 2026 09:00:00 +0900',
        descriptionHtml:
          '<p>본문 <a href="https://cora.example/t/AbC123xYz9">링크</a></p>',
      },
      {
        title: '둘째 글',
        link: 'https://myblog.tistory.com/entry/hello-world',
        pubDate: 'Mon, 14 Dec 2026 09:00:00 +0900',
        descriptionHtml: '<p>CDATA 본문</p>',
      },
    ]);
  });

  it('finds the 50th item of a fifty item feed when the limit is raised', () => {
    const xml = rss(
      Array.from({ length: 50 }, (_, i) => item(i + 1)).join('\n'),
    );
    expect(parseNaverRss(xml).items).toHaveLength(20);
    const all = parseNaverRss(xml, 200).items;
    expect(all).toHaveLength(50);
    expect(all[49].title).toBe('글 50');
  });

  it('does not read a doctype or entity declaration in a tistory feed', () => {
    const withDoctype = TISTORY_RSS.replace(
      '<rss',
      '<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss',
    );
    expect(
      (errorOf(() => parseNaverRss(withDoctype, 200)) as BlogFeedError).kind,
    ).toBe('invalid');
    const withEntity = TISTORY_RSS.replace('<rss', '<!ENTITY y "z"><rss');
    expect(
      (errorOf(() => parseNaverRss(withEntity, 200)) as BlogFeedError).kind,
    ).toBe('invalid');
  });
});
