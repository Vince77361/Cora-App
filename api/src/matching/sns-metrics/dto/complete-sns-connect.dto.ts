import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CompleteSnsConnectDto {
  @ApiProperty({
    description:
      '플랫폼 승인 뒤 받은 코드. 개발용 가짜 연동에서는 연결할 계정 아이디를 입력한다.',
    minLength: 1,
    maxLength: 2000,
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  code!: string;

  @ApiProperty({
    description: '연결을 시작할 때 받은 주소의 state 값 그대로.',
    minLength: 1,
    maxLength: 4096,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  state!: string;
}
