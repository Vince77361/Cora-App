import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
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
import { ApproveDraftDto } from './dto/approve-draft.dto';
import { CreateDraftCommentDto } from './dto/create-draft-comment.dto';
import { CreateDraftVersionDto } from './dto/create-draft-version.dto';
import { DraftCommentModel } from './dto/draft-comment.model';
import { DraftOverviewModel } from './dto/draft-overview.model';
import { DraftUploadModel } from './dto/draft-upload.model';
import { DraftVersionModel } from './dto/draft-version.model';
import { SetAdDisclosureDto } from './dto/set-ad-disclosure.dto';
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

  @Post('allow-extra')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'allowExtraDraftRevision',
    summary:
      '수정을 한 번 더 허용한다(브랜드만). 검토 중이고 허용한 횟수를 다 썼을 때만이고, 아니면 409. 크리에이터에게 알림이 간다.',
  })
  @ApiOkResponse({ type: DraftOverviewModel })
  allowExtra(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<DraftOverviewModel> {
    return this.drafts.allowExtra(user.userId, id);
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

  @Post('comments')
  @ApiOperation({
    operationId: 'createDraftComment',
    summary:
      '초안에 댓글을 남긴다(당사자만, 최신 판본이 검토 중일 때만). 영상은 초, 카드뉴스는 장 번호, 블로그는 본문 또는 사진 번호에 단다. 한 개에 300자. 이전 판본이거나 게시 승인 뒤면 409. 상대에게 알림이 간다.',
  })
  @ApiCreatedResponse({ type: DraftCommentModel })
  comment(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
    @Body() body: CreateDraftCommentDto,
  ): Promise<DraftCommentModel> {
    return this.drafts.comment(user.userId, draftId, body);
  }

  @Put('ad-disclosure')
  @ApiOperation({
    operationId: 'setDraftAdDisclosure',
    summary:
      '내 쪽 "광고 표시를 확인했어요"를 켜거나 끈다(당사자만). 상대의 확인은 바뀌지 않는다. 최신 판본이 검토 중이고 게시 승인 전일 때만이고, 아니면 409. 확인은 판본마다 따로다.',
  })
  @ApiOkResponse({ type: DraftVersionModel })
  setAdDisclosure(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
    @Body() body: SetAdDisclosureDto,
  ): Promise<DraftVersionModel> {
    return this.drafts.setAdDisclosure(user.userId, draftId, body.confirmed);
  }

  @Post('approve')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'approveDraftVersion',
    summary:
      '이 판본(v{n})의 게시를 승인한다(브랜드만). 양쪽이 광고 표시를 확인해야 하고(아니면 409), 보내는 version이 판본 번호와 다르면 400, 최신 판본이 아니면 409 STALE_VERSION(details.latestVersion, details.latestDraftId). 승인하면 협업이 APPROVED가 되고 크리에이터에게 알림이 간다.',
  })
  @ApiOkResponse({ type: DraftVersionModel })
  approve(
    @CurrentUser() user: AuthUser,
    @Param('draftId') draftId: string,
    @Body() body: ApproveDraftDto,
  ): Promise<DraftVersionModel> {
    return this.drafts.approve(user.userId, draftId, body.version);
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
