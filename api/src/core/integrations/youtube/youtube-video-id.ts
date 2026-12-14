// 영상 id는 11자의 영문·숫자·_·-이다.
export const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

// 쇼츠 주소에서 영상 id를 뽑는다: youtube.com/shorts/{id}, youtu.be/{id}.
// 호스트는 정확히 일치할 때만 받는다(youtube.com.evil.test 같은 주소가 통과하면 남의 영상을 내 것으로 낼 수 있다).
export function parseYoutubeVideoId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter((s) => s !== '');
  let candidate: string | undefined;
  if (host === 'youtu.be') {
    if (segments.length === 1) candidate = segments[0];
  } else if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com'
  ) {
    if (segments.length === 2 && segments[0] === 'shorts') {
      candidate = segments[1];
    }
  }
  if (candidate === undefined) return null;
  return YOUTUBE_VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
}
