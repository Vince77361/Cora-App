import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

// 관리자 웹 입력 칸 검사를 로그인·설정 DTO가 같이 쓴다. 관리자 API는 OpenAPI에서 빠지므로 @ApiProperty는 달지 않는다.
// 오류 문구에는 입력값을 넣지 않는다(암호·코드가 응답이나 로그로 돌아오지 않게).

// 아이디는 DB에 소문자로만 있다(CHECK 제약). 사람이 대문자를 섞어 쳐도 같은 계정으로 찾도록
// 앞뒤 공백을 지우고 소문자로 바꾼 뒤 형식을 본다.
export const AdminLoginField = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    IsString({ message: '아이디를 확인해 주세요.' }),
    Matches(/^[a-z0-9.-]{3,40}$/, { message: '아이디를 확인해 주세요.' }),
  );

// 로그인 암호는 길이 상한만 본다(긴 입력으로 scrypt를 오래 붙잡지 못하게). 하한은 설정 때 정한다.
export const AdminPasswordField = () =>
  applyDecorators(
    IsString({ message: '암호를 확인해 주세요.' }),
    MinLength(1, { message: '암호를 확인해 주세요.' }),
    MaxLength(128, { message: '암호는 128자까지예요.' }),
  );

// 새 암호(설계 3.2: 12자 이상, 최대 128자).
export const AdminNewPasswordField = () =>
  applyDecorators(
    IsString({ message: '암호를 확인해 주세요.' }),
    MinLength(12, { message: '암호는 12자 이상이어야 해요.' }),
    MaxLength(128, { message: '암호는 128자까지예요.' }),
  );

// 인증 앱의 6자리 숫자.
export const AdminTotpCodeField = () =>
  applyDecorators(
    IsString({ message: '인증 코드를 확인해 주세요.' }),
    Matches(/^\d{6}$/, { message: '인증 코드는 숫자 6자리예요.' }),
  );

// 설정 코드(대문자·숫자 24자). 옮겨 적다 생긴 앞뒤 공백·소문자는 받아 준다. 해시 전에 서비스도 같은 정리를 한다.
export const AdminSetupCodeField = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toUpperCase() : value,
    ),
    IsString({ message: '설정 코드를 확인해 주세요.' }),
    Length(24, 24, { message: '설정 코드를 확인해 주세요.' }),
    Matches(/^[A-Z0-9]{24}$/, { message: '설정 코드를 확인해 주세요.' }),
  );
