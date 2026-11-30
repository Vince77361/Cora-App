import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateBy,
} from 'class-validator';
import { NO_UNSAFE_CONTROL_CHARS } from '../../../core/common/text-validation';
import { ONE_LINE_TEXT } from './run-command.dto';

// 관리자 웹의 대화 보기·운영팀 메시지(설계 6장, W7). 관리자 API는 OpenAPI에서 빠지므로 @ApiProperty를 달지 않는다.
// 오류 문구에 입력값을 넣지 않는다.

export const CONVERSATION_READ_MAX = 200;
export const NOTE_TEXT_MAX = 500;

const trimmed = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

// GET /admin/api/conversations/:id?limit= (show-conversation과 같은 한도: 기본 50, 최대 200).
export class ConversationReadQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: '메시지 수를 확인해 주세요.' })
  @Min(1, { message: '메시지 수를 확인해 주세요.' })
  @Max(CONVERSATION_READ_MAX, { message: '메시지 수를 확인해 주세요.' })
  limit?: number;
}

// POST /admin/api/conversations/:id/notes 본문. 실행한 사람은 받지 않는다(세션의 운영자).
export class PostNoteDto {
  // 앞뒤 공백을 지운 뒤 1~500자. 글자 수는 코드 포인트로 센다(운영 명령 post-note·메시지 DB 제약과 같다).
  // 줄바꿈·탭은 대화 메시지처럼 받고, 그 밖의 제어 문자는 받지 않는다(text-validation.ts).
  @Transform(trimmed)
  @IsString({ message: '보낼 글을 확인해 주세요.' })
  @ValidateBy({
    name: 'noteLength',
    validator: {
      validate: (value: unknown): boolean => {
        if (typeof value !== 'string') return false;
        const length = Array.from(value).length;
        return length >= 1 && length <= NOTE_TEXT_MAX;
      },
      defaultMessage: (): string =>
        `보낼 글은 1자 이상 ${NOTE_TEXT_MAX}자 이하로 적어 주세요.`,
    },
  })
  @Matches(NO_UNSAFE_CONTROL_CHARS, {
    message: '보낼 글에는 제어 문자를 쓸 수 없어요.',
  })
  text!: string;

  // 명령 실행과 같은 사유 규칙(설계 3.8): 한 줄, 앞뒤 공백을 지운 뒤 5~500자.
  @Transform(trimmed)
  @IsString({ message: '사유를 확인해 주세요.' })
  @Length(5, 500, { message: '사유는 5자 이상 500자 이하로 적어 주세요.' })
  @Matches(ONE_LINE_TEXT, {
    message: '사유에는 줄바꿈이나 제어 문자를 쓸 수 없어요.',
  })
  reason!: string;
}
