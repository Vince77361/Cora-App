import { createHash } from 'node:crypto';

// 이름과 주소가 같으면 같은 가게로 본다. 띄어쓰기와 대소문자 차이로 같은 가게가 둘로 갈리지 않게 지우고 계산한다.
// 앞의 문자열은 나중에 다른 출처(장소 고유 ID)가 생겨도 키가 섞이지 않게 하는 이름표다.
export function placeKeyOf(name: string, address: string): string {
  const normalizedName = name.toLowerCase().replace(/\s+/g, '');
  const normalizedAddress = address.replace(/\s+/g, '');
  return createHash('sha256')
    .update(`naver-local|${normalizedName}|${normalizedAddress}`)
    .digest('hex')
    .slice(0, 32);
}
