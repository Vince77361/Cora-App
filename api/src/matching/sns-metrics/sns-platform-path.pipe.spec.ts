import { AppError } from '../../core/common/errors/app-error';
import { SnsPlatformPathPipe } from './sns-platform-path.pipe';

describe('SnsPlatformPathPipe', () => {
  const pipe = new SnsPlatformPathPipe();

  it('maps instagram, tiktok and threads to the server values', () => {
    expect(pipe.transform('instagram')).toBe('INSTAGRAM');
    expect(pipe.transform('tiktok')).toBe('TIKTOK');
    expect(pipe.transform('threads')).toBe('THREADS');
  });

  it.each(['INSTAGRAM', 'youtube', 'naver_blog', 'constructor', ''])(
    'rejects %p as not found',
    (value) => {
      expect(() => pipe.transform(value)).toThrow(AppError);
    },
  );
});
