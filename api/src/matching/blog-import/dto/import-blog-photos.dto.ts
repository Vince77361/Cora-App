import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { FeaturedPostsService } from '../../../accounts/creators/featured-posts.service';

// 고른 사진 한 장. 서버는 이 값을 믿지 않고 자기가 읽은 RSS 목록에 그 글·그 사진이 있는지 다시 본다.
export class BlogPhotoPickDto {
  @ApiProperty({ maxLength: 200, description: '목록이 준 글 주소.' })
  @IsString()
  @MaxLength(200)
  postLink!: string;

  @ApiProperty({ maxLength: 2048, description: '목록이 준 사진 주소.' })
  @IsString()
  @MaxLength(2048)
  imageUrl!: string;
}

export class ImportBlogPhotosDto {
  @ApiProperty({
    type: [BlogPhotoPickDto],
    minItems: 1,
    maxItems: FeaturedPostsService.MAX_POSTS,
    description:
      '가져올 사진(한 번에 1~3장). 대표 게시물 한도(3개)는 저장할 때 검사한다.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FeaturedPostsService.MAX_POSTS)
  @ValidateNested({ each: true })
  @Type(() => BlogPhotoPickDto)
  items!: BlogPhotoPickDto[];

  // true가 아니면 서버가 400으로 거절한다(문구는 서비스가 준다).
  @ApiProperty({
    type: Boolean,
    description:
      '"내가 찍었거나 써도 되는 사진이에요"를 체크했는지. true여야 가져온다.',
  })
  @IsBoolean()
  rightsConfirmed!: boolean;
}
