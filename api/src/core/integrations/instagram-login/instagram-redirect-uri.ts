// 인스타그램 OAuth가 돌아올 주소. 앱 대시보드에 등록하는 주소와 한 글자도 다르면 인가가 거절되므로
// 만드는 곳을 이 함수 하나로 둔다. 끝 슬래시는 지운다(설정에 붙어 있어도 `//`가 생기지 않게).
export function instagramRedirectUri(base: string): string {
  return `${base.replace(/\/+$/, '')}/sns/oauth/instagram/callback`;
}
