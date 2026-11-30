// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 서비스·컨트롤러는 태그 before-advertiser-merge에 있다.
import { AppError } from '../../../core/common/errors/app-error';
import { draftPath, extensionFor } from './draft-paths';

describe('draftPath', () => {
  it('builds <collaboration>/v<version>/p<piece>/<ordinal>-<uuid>.<ext>', () => {
    expect(draftPath('c1', 2, 3, 4, 'jpg', 'abc')).toBe('c1/v2/p3/4-abc.jpg');
  });

  it('makes a different path every time for the same slot', () => {
    expect(draftPath('c1', 1, 1, 1, 'mp4')).not.toBe(
      draftPath('c1', 1, 1, 1, 'mp4'),
    );
  });

  it('maps allowed content types to extensions and rejects the rest', () => {
    expect(extensionFor('video/quicktime')).toBe('mov');
    expect(extensionFor('image/heic')).toBe('heic');
    expect(() => extensionFor('application/pdf')).toThrow(AppError);
  });
});
