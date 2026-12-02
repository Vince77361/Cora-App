import { AppError } from './errors/app-error';
import { creatorTags, normalizeTags, principleTags } from './creator-tags';

// 던진 오류를 꺼내 코드와 문구를 확인한다.
function errorOf(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('normalizeTags', () => {
  it('strips hashes and spaces and drops duplicates', () => {
    expect(normalizeTags(['#데일리룩', ' 브이로그 ', '데일리룩'])).toEqual([
      '데일리룩',
      '브이로그',
    ]);
  });

  it('drops empty tags', () => {
    expect(normalizeTags(['', ' ', '#', '##  '])).toEqual([]);
  });

  it('rejects a fourth tag', () => {
    expect(() => normalizeTags(['a', 'b', 'c', 'd'])).toThrow(AppError);
  });

  it('does not count duplicates and empty tags toward the limit', () => {
    expect(normalizeTags(['a', 'a', '', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('rejects a tag longer than 12 characters', () => {
    expect(() => normalizeTags(['가나다라마바사아자차카타파'])).toThrow(
      AppError,
    );
  });

  it('accepts a tag of exactly 12 characters', () => {
    expect(normalizeTags(['가나다라마바사아자차카타'])).toEqual([
      '가나다라마바사아자차카타',
    ]);
  });

  it('rejects symbols other than underscore', () => {
    expect(() => normalizeTags(['데일리-룩'])).toThrow(AppError);
    expect(normalizeTags(['데일리_룩'])).toEqual(['데일리_룩']);
  });

  it('reports a 400 validation error with the plain message', () => {
    expect(errorOf(() => normalizeTags(['데일리-룩']))).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: '꼬리표는 한글, 영문, 숫자, _만 12자까지 쓸 수 있어요.',
    });
    expect(errorOf(() => normalizeTags(['a', 'b', 'c', 'd']))).toMatchObject({
      code: 'VALIDATION_FAILED',
      message: '꼬리표는 3개까지 달 수 있어요.',
    });
  });
});

describe('principleTags', () => {
  it('builds principle tags with the short field name first', () => {
    expect(
      principleTags({
        fields: ['ACCESSORY'],
        faceOk: false,
        scriptOk: true,
        honestReview: true,
      }),
    ).toEqual(['액세서리', '얼굴출연없음', '솔직후기']);
  });

  it('keeps the whole label when it has no middle dot', () => {
    expect(
      principleTags({
        fields: ['FASHION'],
        faceOk: true,
        scriptOk: false,
        honestReview: false,
      }),
    ).toEqual(['패션', '대본낭독없음']);
  });

  it('leaves out the field when the list is empty', () => {
    expect(
      principleTags({
        fields: [],
        faceOk: false,
        scriptOk: false,
        honestReview: false,
      }),
    ).toEqual(['얼굴출연없음', '대본낭독없음']);
  });
});

describe('creatorTags', () => {
  it('puts custom tags before principle tags', () => {
    expect(
      creatorTags(['데일리룩'], {
        fields: ['ACCESSORY'],
        faceOk: false,
        scriptOk: true,
        honestReview: false,
      }),
    ).toEqual(['데일리룩', '액세서리', '얼굴출연없음']);
  });

  it('keeps only custom tags when principles are missing', () => {
    expect(creatorTags(['데일리룩'], null)).toEqual(['데일리룩']);
  });

  it('does not repeat a custom tag that a principle also makes', () => {
    expect(
      creatorTags(['솔직후기'], {
        fields: [],
        faceOk: true,
        scriptOk: true,
        honestReview: true,
      }),
    ).toEqual(['솔직후기']);
  });
});
