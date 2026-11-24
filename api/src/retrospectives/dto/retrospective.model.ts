import { ApiProperty } from '@nestjs/swagger';
import { RetroChip } from '@prisma/client';
import { NewProposalTargetModel } from '../../keep/dto/next-step.model';

// 내가 쓴 회고. 나만 읽는 기록이라 상대에게 가는 어떤 응답에도 이 값이 없다.
export class RetrospectiveModel {
  @ApiProperty({ format: 'uuid' })
  collaborationId!: string;

  @ApiProperty({
    description:
      '상대 이름: 크리에이터에게는 가게나 브랜드 이름, 맡긴 쪽에게는 크리에이터의 활동 이름.',
  })
  counterpartName!: string;

  @ApiProperty({ enum: RetroChip, enumName: 'RetroChip', isArray: true })
  goodPoints!: RetroChip[];

  @ApiProperty({ enum: RetroChip, enumName: 'RetroChip', isArray: true })
  changePoints!: RetroChip[];

  @ApiProperty({ type: String, format: 'date', nullable: true })
  nextAvailableFrom!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  nextHopeFee!: number | null;

  @ApiProperty({
    description: '"새 제안 만들기"면 true, "이번만 할래요"면 false.',
  })
  wantAgain!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({
    type: NewProposalTargetModel,
    nullable: true,
    description:
      '"새 제안 만들기"가 열 곳. 보관함의 "다음 걸음"과 같은 규칙으로 정한다: 상대가 보이지 않거나(차단 등) 열린 오퍼·지원·끝나지 않은 협업이 있거나 진행 중인 캠페인이 없으면 null이다.',
  })
  newProposal!: NewProposalTargetModel | null;
}
