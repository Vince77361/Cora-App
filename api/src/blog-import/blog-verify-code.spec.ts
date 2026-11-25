import { containsVerifyCode, newVerifyCode } from './blog-verify-code';

describe('blog verify code', () => {
  it('makes a code of CORA and six unambiguous characters', () => {
    const code = newVerifyCode();
    expect(code).toMatch(/^CORA-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    // 헷갈리는 0 O 1 I L은 어떤 난수에서도 나오지 않는다: 알파벳 끝까지 차례로 뽑아 본다.
    const seen = new Set<string>();
    for (let i = 0; i < 31; i += 1) {
      seen.add(newVerifyCode(() => i).slice(5, 6));
    }
    expect([...seen].join('')).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789');
    // 주입한 난수는 알파벳 길이를 상한으로 받는다.
    const maxes: number[] = [];
    newVerifyCode((max) => {
      maxes.push(max);
      return 0;
    });
    expect(maxes).toEqual([31, 31, 31, 31, 31, 31]);
  });

  it('finds the code in a channel description regardless of case', () => {
    expect(
      containsVerifyCode('맛집 블로그예요 CORA-AB23CD', 'CORA-AB23CD'),
    ).toBe(true);
    expect(containsVerifyCode('cora-ab23cd 입니다', 'CORA-AB23CD')).toBe(true);
    // 한글 바로 뒤나 문장 부호 사이에 붙여 넣어도 찾는다(영숫자만 경계를 막는다).
    expect(containsVerifyCode('맛집 블로그CORA-AB23CD.', 'CORA-AB23CD')).toBe(
      true,
    );
    expect(containsVerifyCode('(CORA-AB23CD)', 'CORA-AB23CD')).toBe(true);
    expect(containsVerifyCode('소개글', 'CORA-AB23CD')).toBe(false);
    expect(containsVerifyCode('', 'CORA-AB23CD')).toBe(false);
  });

  it('does not match the code inside a longer word', () => {
    expect(containsVerifyCode('XCORA-AB23CD', 'CORA-AB23CD')).toBe(false);
    expect(containsVerifyCode('CORA-AB23CD7', 'CORA-AB23CD')).toBe(false);
    expect(containsVerifyCode('CORA-AB23C', 'CORA-AB23CD')).toBe(false);
    // 코드의 글자가 정규식으로 읽히지 않는다(빼기 말고 다른 글자로 바뀐 것은 다른 코드다).
    expect(containsVerifyCode('CORAXAB23CD', 'CORA-AB23CD')).toBe(false);
  });
});
