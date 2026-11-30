import {
  parseSnsPostUrl,
  PostRef,
  SnsPlatform,
} from '../../core/integrations/platform-metrics';

// 협업이 가리키는 게시물. 제출 때 저장한 platform·postKey가 있으면 그것을 믿는다(제출 시점의 해석이
// 이후 파서 변경에 흔들리지 않게). 옛 행처럼 없으면 제출 주소를 지금 파서로 해석하고, 안 되면 null이다.
export function postRefOf(c: {
  platform: SnsPlatform | null;
  postKey: string | null;
  submittedUrl: string | null;
}): PostRef | null {
  const parsed =
    c.submittedUrl !== null ? parseSnsPostUrl(c.submittedUrl) : null;
  if (c.platform !== null && c.postKey) {
    // url은 표시·로그용이다. 정규화한 주소가 있으면 그것, 없으면 제출한 주소 그대로(없으면 빈 문자열).
    // postKey로 주소를 새로 만들지 않는다: 플랫폼마다 주소 모양이 달라 잘못 만들면 다른 게시물을 가리킨다.
    return {
      platform: c.platform,
      postKey: c.postKey,
      url: parsed?.url ?? c.submittedUrl ?? '',
    };
  }
  return parsed;
}
