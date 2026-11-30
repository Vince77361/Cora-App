import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// 이 글자들이 네이버로 나가는 검색어가 되므로 줄바꿈 같은 제어문자와 줄·문단 구분자(U+2028/2029)는 받지 않는다.
export const NO_CONTROL_CHARS = /^[^\p{Cc}\p{Zl}\p{Zp}]*$/u;
export const NO_CONTROL_CHARS_MESSAGE = '입력할 수 없는 글자가 들어 있어요.';

// 네이버에서 가게를 찾을 때 서버가 받는 값. 네이버로 나가는 것은 이 두 값뿐이다.
export class NaverSearchQueryDto {
  @ApiProperty({ minLength: 1, maxLength: 30, description: '가게 이름.' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  @Matches(NO_CONTROL_CHARS, { message: NO_CONTROL_CHARS_MESSAGE })
  name!: string;

  @ApiProperty({
    required: false,
    maxLength: 20,
    description: '동네(선택). 같은 이름이 많을 때 좁힌다.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  @Matches(NO_CONTROL_CHARS, { message: NO_CONTROL_CHARS_MESSAGE })
  area?: string;
}
