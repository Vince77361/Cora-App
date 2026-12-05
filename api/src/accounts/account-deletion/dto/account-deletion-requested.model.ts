import { ApiProperty } from '@nestjs/swagger';

export class AccountDeletionRequestedModel {
  @ApiProperty({
    enum: ['REQUESTED'],
    description:
      '탈퇴를 받았다. 로그인은 이 순간부터 막히고, 정리는 서버가 이어서 끝낸다. 앱은 바로 로그아웃한다.',
  })
  status!: 'REQUESTED';
}
