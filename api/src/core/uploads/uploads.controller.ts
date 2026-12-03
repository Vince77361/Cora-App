import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/current-user.decorator';
import { CreateFeaturedVideoUploadDto } from './dto/create-featured-video-upload.dto';
import { FeaturedVideoUploadModel } from './dto/featured-video-upload.model';
import { CreatePhotoUploadDto } from './dto/create-photo-upload.dto';
import { PhotoUploadModel } from './dto/photo-upload.model';
import { UploadsService } from './uploads.service';

@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post('photos')
  @ApiOperation({ operationId: 'createPhotoUpload' })
  @ApiCreatedResponse({ type: PhotoUploadModel })
  createPhotoUpload(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreatePhotoUploadDto,
  ): Promise<PhotoUploadModel> {
    return this.uploads.createPhotoUpload(user.userId, dto);
  }

  // 대표 게시물 영상을 이어 올릴(TUS) 주소와 토큰. 크리에이터만.
  @Post('featured-video')
  @ApiOperation({ operationId: 'createFeaturedVideoUpload' })
  @ApiCreatedResponse({ type: FeaturedVideoUploadModel })
  createFeaturedVideoUpload(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFeaturedVideoUploadDto,
  ): Promise<FeaturedVideoUploadModel> {
    return this.uploads.createFeaturedVideoUpload(user.userId, dto);
  }
}
