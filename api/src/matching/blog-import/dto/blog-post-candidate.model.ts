import { ApiProperty } from '@nestjs/swagger';
import { FeaturedPostDraftModel } from '../../../accounts/creators/dto/featured-post-draft.model';

// 블로그 RSS의 글 하나(고르기 화면의 한 묶음). 본문은 내려 주지 않는다(설계 5-2.5: 제목·발행일·글 주소·사진 주소만).
export class BlogPostCandidateModel {
  @ApiProperty({ description: '글 제목.' })
  title!: string;

  @ApiProperty({
    description:
      '글 주소(`https://blog.naver.com/{아이디}/{글 번호}`). 가져오기 요청에 그대로 보낸다.',
  })
  link!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: '발행 시각. RSS에 없거나 읽을 수 없으면 null.',
  })
  publishedAt!: string | null;

  @ApiProperty({
    type: [String],
    maxItems: 10,
    description:
      '글 본문 속 사진 주소(네이버 블로그 사진 호스트만, 최대 10장). 미리 보기는 앱이 이 주소를 직접 연다. 사진이 없으면 빈 목록.',
  })
  imageUrls!: string[];
}

export class BlogPhotoImportFailureModel {
  @ApiProperty({ description: '받지 못한 사진 주소(요청에 보낸 값 그대로).' })
  imageUrl!: string;
}

// 가져오기 결과. 사진 하나가 실패해도 나머지는 가져오고, 실패한 사진은 failed에 담는다.
export class BlogPhotoImportModel {
  @ApiProperty({
    type: [FeaturedPostDraftModel],
    description:
      '복사한 사진의 대표 게시물 초안(source NAVER_BLOG). 저장은 PUT /creators/me/featured-posts.',
  })
  drafts!: FeaturedPostDraftModel[];

  @ApiProperty({ type: [BlogPhotoImportFailureModel] })
  failed!: BlogPhotoImportFailureModel[];
}
