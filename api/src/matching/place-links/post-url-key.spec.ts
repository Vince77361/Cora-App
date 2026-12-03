import { canonicalReviewPostUrl } from './post-url-key';

describe('canonicalReviewPostUrl', () => {
  it.each([
    [
      'https://blog.naver.com/Coratest/223000000001',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://m.blog.naver.com/coratest/223000000001',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://blog.naver.com/coratest/223000000001?from=share&fromRss=true',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://blog.naver.com/coratest/223000000001/',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://blog.naver.com/coratest/223000000001#comments',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://BLOG.NAVER.COM/coratest/0223000000001',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://blog.naver.com/PostView.naver?blogId=CoraTest&logNo=223000000001&redirect=Dlog',
      'https://blog.naver.com/coratest/223000000001',
    ],
    [
      'https://m.blog.naver.com/PostView.nhn?logNo=223000000001&blogId=coratest',
      'https://blog.naver.com/coratest/223000000001',
    ],
    // 개발용 가짜 글 주소는 글 번호 자리에 이름이 온다. 같은 꼴로 남아야 한다.
    [
      'https://blog.naver.com/coratest/place-confirm1',
      'https://blog.naver.com/coratest/place-confirm1',
    ],
  ])('maps the naver blog form %s to one key', (input, expected) => {
    expect(canonicalReviewPostUrl(input)).toBe(expected);
  });

  it.each([
    ['https://Cora.tistory.com/123', 'https://cora.tistory.com/123'],
    [
      'https://cora.tistory.com/123?category=1#top',
      'https://cora.tistory.com/123',
    ],
    ['https://cora.tistory.com/123/', 'https://cora.tistory.com/123'],
    [
      'https://cora.tistory.com/entry/Ramen-Review',
      'https://cora.tistory.com/entry/Ramen-Review',
    ],
  ])('maps the tistory form %s to one key', (input, expected) => {
    expect(canonicalReviewPostUrl(input)).toBe(expected);
  });

  it('gives the same key when the key is normalized again', () => {
    const key = canonicalReviewPostUrl(
      'https://m.blog.naver.com/PostView.naver?blogId=A&logNo=007',
    );
    expect(key).toBe('https://blog.naver.com/a/7');
    expect(canonicalReviewPostUrl(key as string)).toBe(key);
  });

  it.each([
    'http://blog.naver.com/coratest/223000000001',
    'https://blog.naver.com/coratest',
    'https://blog.naver.com/coratest/0000',
    'https://blog.naver.com/PostList.naver/223000000001',
    'https://blog.naver.com/PostView.naver?blogId=a',
    'https://blog.naver.com/PostView.naver?blogId=a&blogId=b&logNo=1',
    'https://blog.naver.com@evil.example/coratest/1',
    'https://blog.naver.com:8443/coratest/1',
    'https://blog.naver.com/coratest/../other/1',
    'https://cora.tistory.com/',
    'https://tistory.com/123',
    'https://evil-tistory.com/123',
    'https://www.instagram.com/p/abc/',
    'https://example.com/a/1',
    'not a url',
    '',
    `https://cora.tistory.com/${'a'.repeat(500)}`,
  ])('returns null for %s', (input) => {
    expect(canonicalReviewPostUrl(input)).toBeNull();
  });
});
