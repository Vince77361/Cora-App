import { extractImageUrls, NAVER_BLOG_IMAGE_HOSTS } from './naver-hosts';

describe('extractImageUrls', () => {
  it('lists the image hosts from the design', () => {
    expect([...NAVER_BLOG_IMAGE_HOSTS].sort()).toEqual(
      [
        'blogthumb.pstatic.net',
        'postfiles.pstatic.net',
        'blogfiles.pstatic.net',
        'mblogthumb-phinf.pstatic.net',
        'blogpfthumb-phinf.pstatic.net',
      ].sort(),
    );
  });

  it('extracts img src and data-lazy-src from naver hosts only', () => {
    const html = `
      <p>글</p>
      <IMG SRC="https://blogthumb.pstatic.net/MjAy/a.jpg?type=w2&amp;x=1" alt="a">
      <img class="lazy" src='https://postfiles.pstatic.net/b.png' data-lazy-src="https://mblogthumb-phinf.pstatic.net/c.jpg">
      <img src=https://blogfiles.pstatic.net/d.jpg>
      <img alt="x > y" src="https://blogthumb.pstatic.net/e.jpg">
      <img src="https://example.com/f.jpg">
      <img data-src="https://blogthumb.pstatic.net/not-this.jpg">
      <imgx src="https://blogthumb.pstatic.net/not-img.jpg">
      <a href="https://blogthumb.pstatic.net/link.jpg">링크</a>
      <img src="https://blogthumb.pstatic.net/MjAy/a.jpg?type=w2&x=1">
    `;
    expect(extractImageUrls(html)).toEqual([
      'https://blogthumb.pstatic.net/MjAy/a.jpg?type=w2&x=1',
      'https://postfiles.pstatic.net/b.png',
      'https://mblogthumb-phinf.pstatic.net/c.jpg',
      'https://blogfiles.pstatic.net/d.jpg',
      'https://blogthumb.pstatic.net/e.jpg',
    ]);
  });

  it('drops http and lookalike hosts such as pstatic.net.evil.example', () => {
    const html = [
      'http://blogthumb.pstatic.net/a.jpg',
      'https://blogthumb.pstatic.net.evil.example/a.jpg',
      'https://evil.example/blogthumb.pstatic.net/a.jpg',
      'https://xblogthumb.pstatic.net/a.jpg',
      'https://pstatic.net/a.jpg',
      'https://blogthumb.pstatic.net:8443/a.jpg',
      'https://user:pw@blogthumb.pstatic.net/a.jpg',
      '//blogthumb.pstatic.net/a.jpg',
      '/relative/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://BLOGTHUMB.PSTATIC.NET/ok.jpg',
    ]
      .map((src) => `<img src="${src}">`)
      .join('');
    // 대문자 호스트는 URL이 소문자로 바꾸므로 같은 호스트다.
    expect(extractImageUrls(html)).toEqual([
      'https://blogthumb.pstatic.net/ok.jpg',
    ]);
  });

  it('finds images after characters that change length when lowercased', () => {
    // 'İ'는 소문자로 바꾸면 두 글자가 된다. 소문자 사본의 위치를 원문에 쓰면 뒤의 사진을 놓친다.
    const html = `
      <p>İSTANBUL İZMİR İ İ İ İ</p>
      <img src="https://blogthumb.pstatic.net/a.jpg">
      <p>İİİİİİİİİİİİ</p>
      <IMG src="https://postfiles.pstatic.net/b.png">
      <img data-lazy-src="https://blogfiles.pstatic.net/c.jpg">
    `;
    expect(extractImageUrls(html)).toEqual([
      'https://blogthumb.pstatic.net/a.jpg',
      'https://postfiles.pstatic.net/b.png',
      'https://blogfiles.pstatic.net/c.jpg',
    ]);
  });

  it('caps images per post at ten', () => {
    const html = Array.from(
      { length: 15 },
      (_, i) => `<img src="https://blogthumb.pstatic.net/${i}.jpg">`,
    ).join('');
    const urls = extractImageUrls(html);
    expect(urls).toHaveLength(10);
    expect(urls[9]).toBe('https://blogthumb.pstatic.net/9.jpg');
    expect(extractImageUrls(html, 2)).toHaveLength(2);
  });
});
