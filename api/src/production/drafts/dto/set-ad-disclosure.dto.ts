import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class SetAdDisclosureDto {
  @ApiProperty({
    description:
      '내 쪽 "광고 표시를 확인했어요"를 켜면 true, 끄면 false. 상대의 확인은 바뀌지 않는다.',
  })
  @IsBoolean()
  confirmed!: boolean;
}
