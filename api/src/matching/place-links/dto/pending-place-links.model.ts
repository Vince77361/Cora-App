import { ApiProperty } from '@nestjs/swagger';
import { PlaceLinkCardModel } from './place-link-card.model';

export class PendingPlaceLinksModel {
  @ApiProperty({
    type: [PlaceLinkCardModel],
    description: '답을 기다리는 확인 카드. 최신순 최대 20개.',
  })
  items!: PlaceLinkCardModel[];
}
