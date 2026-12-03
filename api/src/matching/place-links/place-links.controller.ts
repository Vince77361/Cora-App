import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { PendingPlaceLinksModel } from './dto/pending-place-links.model';
import { PlaceLinkCardModel } from './dto/place-link-card.model';
import { PlaceLinksService } from './place-links.service';

// 광고주 계정만 쓴다(역할 확인은 서비스). 남의 줄 id는 없는 줄처럼 404다.
@ApiBearerAuth()
@Controller('stores/me/place-links')
export class PlaceLinksController {
  constructor(private readonly links: PlaceLinksService) {}

  @Get('pending')
  @ApiOperation({
    operationId: 'listMyPendingPlaceLinks',
    summary: '"이 가게가 맞나요?" 확인을 기다리는 카드(최신순 최대 20개).',
  })
  @ApiOkResponse({ type: PendingPlaceLinksModel })
  pending(@CurrentUser() user: AuthUser): Promise<PendingPlaceLinksModel> {
    return this.links.listPending(user.userId);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'confirmMyPlaceLink',
    summary:
      '"맞아요". 같은 답을 다시 보내면 200, 반대 답이면 409, 그 사이 다른 가게가 연결했으면 409.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlaceLinkCardModel })
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlaceLinkCardModel> {
    return this.links.answer(user.userId, id, 'confirm');
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'rejectMyPlaceLink',
    summary: '"아니에요". 같은 답을 다시 보내면 200, 반대 답이면 409.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlaceLinkCardModel })
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlaceLinkCardModel> {
    return this.links.answer(user.userId, id, 'reject');
  }

  @Post(':id/unlink')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'unlinkMyPlaceLink',
    summary:
      '잘못 붙은 글을 뗀다. 점수 자동·확인 카드로 붙은 줄만 받고, 지도 링크·운영자 줄은 409다.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PlaceLinkCardModel })
  unlink(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlaceLinkCardModel> {
    return this.links.answer(user.userId, id, 'unlink');
  }
}
