import { ApiProperty } from '@nestjs/swagger';

// 네이버 검색이 찾은 가게 후보. 업종 분류·좌표·지도 링크는 서버가 가게를 만들 때만 쓰고 응답에 내지 않는다.
export class NaverPlaceCandidateModel {
  @ApiProperty({
    description: '같은 가게를 가리키는 키. 가게를 만들 때 그대로 돌려 보낸다.',
  })
  placeKey!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  category!: string | null;

  @ApiProperty({ description: '도로명 주소(없으면 지번 주소).' })
  address!: string;

  @ApiProperty({ type: String, nullable: true })
  neighborhood!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionSido!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionSigungu!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '지점 이름(예: 성수점).',
  })
  branchLabel!: string | null;
}
