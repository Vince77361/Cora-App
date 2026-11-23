import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NO_CONTROL_CHARS } from './naver-search-query.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// 고른 후보로 가게를 만든다. 서버가 name·area로 다시 검색해 placeKey가 같은 후보를 찾으므로
// 후보의 이름·주소 같은 값은 받지 않는다(클라이언트가 보낸 값을 믿지 않는다).
export class CreateFromNaverDto {
  @ApiProperty({ minLength: 1, maxLength: 30, description: '찾을 때 쓴 이름.' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  @Matches(NO_CONTROL_CHARS, { message: '입력할 수 없는 글자가 들어 있어요.' })
  name!: string;

  @ApiProperty({
    required: false,
    maxLength: 20,
    description: '찾을 때 쓴 동네.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  @Matches(NO_CONTROL_CHARS, { message: '입력할 수 없는 글자가 들어 있어요.' })
  area?: string;

  @ApiProperty({
    description: '고른 후보의 placeKey(검색 결과가 준 32자 16진수).',
    pattern: '^[0-9a-f]{32}$',
  })
  @IsString()
  @Matches(/^[0-9a-f]{32}$/, { message: '고른 가게를 확인할 수 없어요.' })
  placeKey!: string;
}
