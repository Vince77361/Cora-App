import { PipeTransform } from '@nestjs/common';
import { AppError } from '../../core/common/errors/app-error';
import { ConnectPlatform } from '../../core/integrations/platform-metrics';

const BY_PATH: Readonly<Record<string, ConnectPlatform>> = {
  tiktok: 'TIKTOK',
  threads: 'THREADS',
};

// 경로의 {platform}을 서버 값으로 바꾼다. 소문자 tiktok·threads만 받고, 그 밖은 404다.
// 인스타그램은 일부러 받지 않는다: 토큰이 아직 옛 표에 있어 새 길로 지우거나 해제하면 안 된다(설계 B4).
// 객체 속성 이름(constructor 등)이 걸리지 않도록 자기 속성만 본다.
export class SnsPlatformPathPipe implements PipeTransform<
  string,
  ConnectPlatform
> {
  transform(value: string): ConnectPlatform {
    const platform = Object.hasOwn(BY_PATH, value) ? BY_PATH[value] : undefined;
    if (platform === undefined) {
      throw new AppError('NOT_FOUND', '플랫폼을 찾을 수 없어요.');
    }
    return platform;
  }
}
