import { parseYoutubeVideoId } from './youtube-video-id';

describe('parseYoutubeVideoId', () => {
  it('reads the id from a shorts url', () => {
    expect(
      parseYoutubeVideoId('https://www.youtube.com/shorts/abcDEF_ghi-'),
    ).toBe('abcDEF_ghi-');
    expect(
      parseYoutubeVideoId('https://youtube.com/shorts/abcDEF_ghi1?si=xyz'),
    ).toBe('abcDEF_ghi1');
    expect(
      parseYoutubeVideoId('https://m.youtube.com/shorts/abcDEF_ghi1'),
    ).toBe('abcDEF_ghi1');
  });

  it('reads the id from a youtu.be url', () => {
    expect(parseYoutubeVideoId('https://youtu.be/abcDEF_ghi1')).toBe(
      'abcDEF_ghi1',
    );
    expect(parseYoutubeVideoId('https://youtu.be/abcDEF_ghi1?t=3')).toBe(
      'abcDEF_ghi1',
    );
  });

  it('returns null when the id is 10 or 12 characters', () => {
    expect(parseYoutubeVideoId('https://youtu.be/abcDEF_ghi')).toBeNull();
    expect(parseYoutubeVideoId('https://youtu.be/abcDEF_ghi12')).toBeNull();
    expect(
      parseYoutubeVideoId('https://www.youtube.com/shorts/abcDEF_ghi'),
    ).toBeNull();
    expect(
      parseYoutubeVideoId('https://www.youtube.com/shorts/abcDEF_ghi12'),
    ).toBeNull();
  });

  it('returns null for other hosts, other paths and non-urls', () => {
    expect(
      parseYoutubeVideoId('https://example.com/shorts/abcDEF_ghi1'),
    ).toBeNull();
    expect(
      parseYoutubeVideoId('https://notyoutube.com/shorts/abcDEF_ghi1'),
    ).toBeNull();
    expect(
      parseYoutubeVideoId('https://youtube.com.evil.test/shorts/abcDEF_ghi1'),
    ).toBeNull();
    expect(
      parseYoutubeVideoId('https://www.youtube.com/watch?v=abcDEF_ghi1'),
    ).toBeNull();
    expect(parseYoutubeVideoId('not a url')).toBeNull();
    expect(parseYoutubeVideoId('')).toBeNull();
  });
});
