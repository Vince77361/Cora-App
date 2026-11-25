import { ApiProperty } from '@nestjs/swagger';

// 블로그 본인 확인 상태. 코드는 비밀값이 아니라 크리에이터가 블로그 소개글에 붙여 넣는 값이다.
export class BlogVerificationModel {
  @ApiProperty({
    description: '확인할 네이버 블로그 아이디(프로필에 적은 값).',
  })
  blogId!: string;

  @ApiProperty({
    description: '블로그 소개글에 붙여 넣을 확인 코드. CORA- 뒤에 6자.',
    example: 'CORA-AB23CD',
  })
  code!: string;

  @ApiProperty({ description: '본인 확인이 끝났으면 true.' })
  verified!: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '확인된 시각. 확인 전이면 null.',
  })
  verifiedAt!: string | null;
}
