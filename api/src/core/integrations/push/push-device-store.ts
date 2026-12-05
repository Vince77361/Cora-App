// 푸시를 보낼 기기 목록을 읽고, 더는 쓸 수 없는 기기를 지우는 포트.
// 기기 행은 accounts/devices가 갖고 있고, 푸시 어댑터는 그 모듈 안쪽을 몰라서 이 포트만 본다(DevicesModule이 구현을 낸다).
export interface PushDevice {
  // 로그에는 토큰 원문이 아니라 이 ID만 남긴다.
  id: string;
  token: string;
  platform: 'IOS' | 'ANDROID';
}

export abstract class PushDeviceStore {
  abstract listForUser(userId: string): Promise<PushDevice[]>;
  // FCM이 "등록되지 않은 토큰"이라고 답한 기기를 지운다. 이미 없어도 오류가 아니다.
  abstract removeById(id: string): Promise<void>;
}
