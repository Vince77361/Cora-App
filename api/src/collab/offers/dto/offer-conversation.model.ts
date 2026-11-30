import { ApiProperty } from '@nestjs/swagger';

// 제안 상세의 "대화하기"가 받는 방. 앱은 이 id로 대화방을 연다.
export class OfferConversationModel {
  @ApiProperty({
    format: 'uuid',
    description:
      '이 오퍼의 대화방 id. 오퍼마다 방은 하나라 몇 번 불러도 같은 id다.',
  })
  conversationId!: string;
}
