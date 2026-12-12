import { ViewCountPort, ViewCountUnavailableError } from './view-count.port';

// 인스타그램이 새 길(SNS 지표 어댑터)로 간 뒤 이 포트에 남는 쓰임을 맡는 실제 구현이다:
// 가게 인스타그램의 "평소 조회수"와 platform이 없는 옛 협업. 둘 다 합법적으로 읽을 실제 API가 없다
// (남의 계정을 연결 없이 읽는 Business Discovery를 쓰지 않는다). 그래서 읽기는 늘 "읽지 못함"이고,
// 7일 결과의 평소 비교 상자는 숨겨진다(값이 없을 때와 같다).
export class LegacyViewCountAdapter extends ViewCountPort {
  // 제출의 assertOwnPost가 API로 읽지 못하는 링크(블로그·쇼츠·해석 안 되는 주소)를 모두 이 함수로 묻는다.
  // 거짓이면 그런 제출이 전부 409가 된다. 확인할 수단이 없으니 막지 않는다.
  isOwnedBy(): Promise<boolean> {
    return Promise.resolve(true);
  }

  read(): Promise<number> {
    return Promise.reject(new ViewCountUnavailableError());
  }

  readAccountAverage(): Promise<number> {
    return Promise.reject(new ViewCountUnavailableError());
  }
}
