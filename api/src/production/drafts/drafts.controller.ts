import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../auth/current-user.decorator';
import type { AuthUser } from '../../auth/current-user.decorator';
import { CreateDraftVersionDto } from './dto/create-draft-version.dto';
import { DraftOverviewModel } from './dto/draft-overview.model';
import { DraftUploadModel } from './dto/draft-upload.model';
import { DraftVersionModel } from './dto/draft-version.model';
import { DraftsService } from './drafts.service';

@ApiBearerAuth()
@Controller('collaborations/:id/drafts')
export class CollaborationDraftsController {
  constructor(private readonly drafts: DraftsService) {}

  @Get()
  @ApiOperation({
    operationId: 'getDraftOverview',
    summary:
      '초안 올리기와 판본 목록(당사자만, 브랜드 계약만). 올라가는 중인 판본은 크리에이터에게만 보인다.',
  })
  @ApiOkResponse({ type: DraftOverviewModel })
  overview(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<DraftOverviewModel> {
    return this.drafts.overview(user.userId, id);
  }

  @Post()
  @ApiOperation({
    operationId: 'createDraftVersion',
    summary:
      '새 초안 판본을 만들고 파일마다 이어 올리기 토큰을 발급한다(크리에이터만). 올라가는 중인 판본이 있으면 버리고 새로 시작한다. 기획 방향을 검토 요청하기 전, 승인 뒤, 방향 수정 요청 중, 허용 횟수를 다 쓴 때는 409.',
  })
  @ApiCreatedResponse({ type: DraftUploadModel })
  create(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: CreateDraftVersionDto,
  ): Promise<DraftUploadModel> {
    return this.drafts.create(user.userId, id, body);
  }
}

@ApiBearerAuth()
@Controller('drafts/:draftId')
export class DraftsController {
  constructor(private readonly drafts: DraftsService) {}

  @Get()
  @ApiOperation({
    operationId: 'getDraftVersion',
    summary:
      '초안 판본과 파일 읽기 주소(당사자만, 제출된 판본만). 주소는 1시간짜리 서명 주소이고 당사자가 아니면 404라 주소를 만들지 않는다. 파일이 정리된 판본은 주소가 null이고 파일 번호는 남는다.',
  })
  @ApiOkResponse({ type: DraftVersionModel })
  get(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
  ): Promise<DraftVersionModel> {
    return this.drafts.getVersion(user.userId, draftId);
  }

  @Post('complete')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'completeDraftVersion',
    summary:
      '초안 제출을 마친다(크리에이터만). 저장소의 실제 파일이 선언과 다르거나 없으면 409. 한 번만 성공하고, 첫 판본이면 GUIDED에서 REVIEWING으로 올라간다. 브랜드에게 알림이 간다.',
  })
  @ApiOkResponse({ type: DraftVersionModel })
  complete(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
  ): Promise<DraftVersionModel> {
    return this.drafts.complete(user.userId, draftId);
  }

  @Post('upload-tokens')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'reissueDraftUploadTokens',
    summary:
      '이어 올리기 토큰을 다시 발급한다(크리에이터만, 올라가는 중인 판본만). 토큰이 만료된 뒤 이어 올리기를 다시 시작할 때 쓴다.',
  })
  @ApiOkResponse({ type: DraftUploadModel })
  reissue(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
  ): Promise<DraftUploadModel> {
    return this.drafts.reissueTokens(user.userId, draftId);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'abandonDraftVersion',
    summary:
      '올라가는 중인 판본을 버린다(크리에이터만). 파일도 지운다. 이미 제출했으면 409.',
  })
  @ApiNoContentResponse()
  async abandon(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
  ): Promise<void> {
    await this.drafts.abandon(user.userId, draftId);
  }
}
