import { ApiProperty } from '@nestjs/swagger';

// REVOKED는 카드로 내지 않는다(운영자가 해제한 줄은 사장님에게 보일 이유가 없다).
export const PLACE_LINK_CARD_STATUSES = [
  'PENDING',
  'LINKED',
  'REJECTED',
] as const;
export type PlaceLinkCardStatus = (typeof PLACE_LINK_CARD_STATUSES)[number];

// 확인 카드 "이 가게가 맞나요?" 한 장(설계 7.3).
export class PlaceLinkCardModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    enum: PLACE_LINK_CARD_STATUSES,
    enumName: 'PlaceLinkCardStatus',
  })
  status!: PlaceLinkCardStatus;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '글이 가리키는 장소 이름.',
  })
  refName!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '글이 가리키는 장소 주소. 없으면 null(화면은 "주소 없음").',
  })
  refAddress!: string | null;

  @ApiProperty({
    description:
      '이 줄을 만든 게시글 주소(글 보기). 근거 글이 없으면 빈 문자열.',
  })
  postUrl!: string;

  @ApiProperty({ description: '내 가게 이름.' })
  storeName!: string;
}
