import { ApiProperty } from '@nestjs/swagger';
import { CommentPositionKind } from '@prisma/client';

// 초안 댓글 한 개. 댓글을 만드는 길(6번 계획 Task 6)이 오기 전에는 판본 응답의 댓글 목록이 늘 비어 있다.
export class DraftCommentModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 3 })
  pieceIndex!: number;

  @ApiProperty({
    enum: CommentPositionKind,
    enumName: 'CommentPositionKind',
    description:
      '댓글이 가리키는 곳의 종류. 영상은 SECOND, 사진은 IMAGE, 블로그 본문은 BODY.',
  })
  positionKind!: CommentPositionKind;

  @ApiProperty({
    type: 'integer',
    nullable: true,
    description: 'SECOND면 초, IMAGE면 장 번호. BODY면 null.',
  })
  position!: number | null;

  @ApiProperty({
    enum: ['COMMISSIONER', 'CREATOR'],
    enumName: 'CollaborationRole',
  })
  authorRole!: 'COMMISSIONER' | 'CREATOR';

  @ApiProperty()
  authorName!: string;

  @ApiProperty({ description: '내가 쓴 댓글이다.' })
  mine!: boolean;

  @ApiProperty()
  text!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;
}
