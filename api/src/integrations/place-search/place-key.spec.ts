import { placeKeyOf } from './place-key';

describe('placeKeyOf', () => {
  it('gives the same key regardless of spacing and case', () => {
    expect(placeKeyOf('Han Geureut Ramen', '서울 성동구 성수이로 100')).toBe(
      placeKeyOf('hangeureutramen', '서울성동구  성수이로100'),
    );
  });

  it('gives different keys for different branches', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).not.toBe(
      placeKeyOf('한그릇 라멘', '서울 마포구 양화로 45'),
    );
  });

  it('returns 32 lowercase hex characters', () => {
    expect(placeKeyOf('한그릇 라멘', '서울 성동구 성수이로 100')).toMatch(
      /^[0-9a-f]{32}$/,
    );
  });
});
