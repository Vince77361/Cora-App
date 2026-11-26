import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateBy,
} from 'class-validator';
import { AdminTotpCodeField } from './admin-fields';

// values는 키마다 문자열이나 안전한 정수 하나만 받는다. 배열·객체·불리언·소수·null은 명령줄 값으로 옮길 수 없어 요청에서 막는다.
// 프로토타입이 Object가 아닌 값(배열 등)도 막는다. 키가 그 명령의 플래그인지는 서비스가 명령을 안 뒤에 본다.
export function isCommandValues(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(value).every(
    (v) =>
      typeof v === 'string' ||
      (typeof v === 'number' && Number.isSafeInteger(v)),
  );
}

// 사유는 한 줄 글이다. 제어 문자(C0·DEL·C1, 줄바꿈·탭 포함)와 줄·문단 구분자를 받지 않는다.
// NUL이 섞이면 감사 기록을 쓰는 Postgres가 거절해 500이 되고 확인 코드만 소모되므로, 확인 단계 전에 400으로 막는다.
// 줄바꿈은 감사 기록 화면의 한 줄을 여러 줄로 보이게 할 수 있어 함께 막는다.
// eslint-disable-next-line no-control-regex
export const ONE_LINE_TEXT = /^[^\u0000-\u001F\u007F-\u009F\u2028\u2029]*$/;

// POST /admin/api/commands/:name 본문(설계 3.9). 실행한 사람(--operator)과 역할은 받지 않는다 — 서버가 세션의 운영자로 채운다.
// 그 밖의 칸은 전역 ValidationPipe(whitelist + forbidNonWhitelisted)가 400으로 막는다.
export class RunCommandDto {
  @ValidateBy({
    name: 'isCommandValues',
    validator: {
      validate: (value: unknown): boolean => isCommandValues(value),
      defaultMessage: (): string =>
        'values는 플래그 이름마다 문자열이나 정수 하나여야 해요.',
    },
  })
  values!: Record<string, string | number>;

  // 쓰기 명령에 필수(서비스가 확인), 5~500자(설계 3.8). 공백만 있는 사유를 받지 않게 앞뒤 공백을 지운 뒤 길이를 본다.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: '사유를 확인해 주세요.' })
  @Length(5, 500, { message: '사유는 5자 이상 500자 이하로 적어 주세요.' })
  @Matches(ONE_LINE_TEXT, {
    message: '사유에는 줄바꿈이나 제어 문자를 쓸 수 없어요.',
  })
  reason?: string;

  // 돈 명령의 확인 단계에서 보내는 인증 앱의 새 코드(숫자 6자리). 오류 문구에 값을 넣지 않는다.
  @IsOptional()
  @AdminTotpCodeField()
  stepUpCode?: string;
}
