import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConsentVia } from '@prisma/client';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

// 버전 이름은 env 검증(CONSENT_VERSION_PATTERN)과 같은 모양만 받는다. 로그와 DB에 남기므로 길이와 문자를 제한한다.
const VERSION = /^[A-Za-z0-9._-]{1,32}$/;

export class RecordConsentsDto {
  @ApiProperty({
    description: '앱이 본 이용약관 버전. 서버의 현재 버전과 다르면 409.',
  })
  @IsString()
  @Matches(VERSION)
  termsVersion!: string;

  @ApiProperty({
    description:
      '앱이 본 개인정보 처리방침 버전. 서버의 현재 버전과 다르면 409.',
  })
  @IsString()
  @Matches(VERSION)
  privacyVersion!: string;

  @ApiPropertyOptional({
    description:
      '만 14세 이상 확인. REQUIRE_AGE_14이고 아직 기록이 없으면 true여야 한다(아니면 400). 한 번 기록되면 다시 받지 않는다.',
  })
  @IsOptional()
  @IsBoolean()
  ageOver14?: boolean;

  @ApiProperty({
    enum: ConsentVia,
    enumName: 'ConsentVia',
    description:
      'SIGN_IN_NOTICE(로그인 안내를 첫 동의로 기록) 또는 CONSENT_SCREEN(동의 화면에서 직접 체크).',
  })
  @IsIn(Object.values(ConsentVia))
  via!: ConsentVia;
}
