import {
  CONNECT_PLATFORMS,
  ConnectPlatform,
  isSnsPlatformOpen,
  SnsPlatform,
} from '../integrations/platform-metrics';

// SNS_PLATFORMS_ENABLED가 열어 둔 플랫폼을 묻는 한 곳. 연결·수락·보상·제출·읽기가 같은 답을 쓰도록
// 판정은 순수 함수(isSnsPlatformOpen)에 두고, 이 클래스는 설정에서 목록을 읽어 오기만 한다.
// 설정이 없거나 값이 비었으면 모두 닫힌 것이다(켜는 쪽이 명시해야 열린다).
export class SnsPlatformGate {
  private readonly enabled: readonly string[];

  constructor(config?: { get(key: string): unknown }) {
    const value = config?.get('SNS_PLATFORMS_ENABLED');
    this.enabled = Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string')
      : [];
  }

  // 설정 없이 목록만으로 만든다(설정이 없는 호출부와 시험용).
  static of(enabled: readonly string[]): SnsPlatformGate {
    return new SnsPlatformGate({ get: () => enabled });
  }

  isOpen(platform: SnsPlatform): boolean {
    return isSnsPlatformOpen(platform, this.enabled);
  }

  openPlatforms(): ConnectPlatform[] {
    return CONNECT_PLATFORMS.filter((p) => this.enabled.includes(p));
  }
}
