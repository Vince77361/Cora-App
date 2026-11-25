import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  Matches,
} from 'class-validator';
import { NO_UNSAFE_CONTROL_CHARS } from '../../../common/text-validation';

export const GUIDE_SCENE_MAX_COUNT = 5;
export const GUIDE_SCENE_MAX_LENGTH = 20;

const trimEach = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? value.map((item: unknown) =>
        typeof item === 'string' ? item.trim() : item,
      )
    : value;

// 장면 이름은 앞뒤 공백을 뗀 뒤 1~20자(보이는 글자 기준)이고 줄바꿈이 없다.
// u 플래그라 이모지 하나가 두 글자로 세어지지 않는다.
const SCENE_PATTERN = /^[^\r\n]{1,20}$/u;

// 나만 보는 초안 저장과 브랜드에 검토 요청이 같은 본문을 쓴다.
export class GuideScenesDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: GUIDE_SCENE_MAX_COUNT,
    description: `장면 이름 1~${GUIDE_SCENE_MAX_COUNT}개. 이름은 앞뒤 공백을 뗀 뒤 1~${GUIDE_SCENE_MAX_LENGTH}자.`,
  })
  @Transform(trimEach)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GUIDE_SCENE_MAX_COUNT)
  @IsString({ each: true })
  @Matches(SCENE_PATTERN, { each: true })
  // NUL 같은 제어 문자는 Postgres 저장에서 500이 되므로 400으로 막는다.
  @Matches(NO_UNSAFE_CONTROL_CHARS, {
    each: true,
    message: '장면 이름에 쓸 수 없는 글자가 들어 있어요.',
  })
  scenes!: string[];
}
