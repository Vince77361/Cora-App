import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { AcceptOfferDto } from './dto/accept-offer.dto';
import { EndedOfferModel } from './dto/ended-offer.model';
import { DeclineOfferDto } from './dto/decline-offer.dto';
import { EndOfferDto } from './dto/end-offer.dto';
import { MarkSeenDto } from './dto/mark-seen.dto';
import { OfferConversationModel } from './dto/offer-conversation.model';
import { OfferVersionModel } from './dto/offer-version.model';
import { ProposeVersionDto } from './dto/propose-version.dto';
import { ReceivedOffersQueryDto } from './dto/received-offers-query.dto';
import { ReceivedOfferModel } from './dto/received-offer.model';
import { SendOfferDto } from './dto/send-offer.dto';
import { SentOfferModel } from './dto/sent-offer.model';
import { StoreHomeSummaryModel } from './dto/store-home-summary.model';
import {
  StoreProposalDto,
  StoreProposalResultModel,
} from './dto/store-proposal.dto';
import { OffersService } from './offers.service';

// 사장님 홈 숫자는 경로가 /stores 아래지만 오퍼 모듈이 만든다. "stores/me/summary"는 한 칸 더 깊어
// "stores/:id"(한 칸)에 읽히지 않는다.
@ApiBearerAuth()
@Controller()
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Post('offers')
  @ApiOperation({ operationId: 'sendOffer' })
  @ApiCreatedResponse({ type: SentOfferModel })
  send(
    @CurrentUser() user: AuthUser,
    @Body() dto: SendOfferDto,
  ): Promise<SentOfferModel> {
    return this.offers.send(user.userId, dto);
  }

  @Get('offers/sent')
  @ApiOperation({ operationId: 'listSentOffers' })
  @ApiOkResponse({ type: [SentOfferModel] })
  listSent(@CurrentUser() user: AuthUser): Promise<SentOfferModel[]> {
    return this.offers.listSent(user.userId);
  }

  @Get('offers/received')
  @ApiOperation({ operationId: 'listReceivedOffers' })
  @ApiOkResponse({ type: [ReceivedOfferModel] })
  listReceived(
    @CurrentUser() user: AuthUser,
    // tab은 값이 new 하나뿐이라 검증만 받고 쓰지 않는다.
    @Query() query: ReceivedOffersQueryDto,
  ): Promise<ReceivedOfferModel[]> {
    void query;
    return this.offers.listReceived(user.userId);
  }

  @Post('offers/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelOffer' })
  @ApiOkResponse({ type: SentOfferModel })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<SentOfferModel> {
    return this.offers.cancel(user.userId, id);
  }

  @Post('offers/:id/accept')
  @HttpCode(200)
  @ApiOperation({ operationId: 'acceptOffer' })
  @ApiOkResponse({
    type: ReceivedOfferModel,
    description:
      '크리에이터도 사장님도 수락한다. 응답은 받은 오퍼 모양이고, 사장님은 collaborationId만 보면 된다.',
  })
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AcceptOfferDto,
  ): Promise<ReceivedOfferModel> {
    return this.offers.accept(user.userId, id, dto.version);
  }

  @Post('offers/:id/versions')
  @ApiOperation({ operationId: 'proposeOfferVersion' })
  @ApiCreatedResponse({ type: OfferVersionModel })
  proposeVersion(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ProposeVersionDto,
  ): Promise<OfferVersionModel> {
    return this.offers.proposeVersion(user.userId, id, dto);
  }

  @Post('stores/:id/proposals')
  @ApiOperation({
    operationId: 'proposeToStore',
    description:
      '크리에이터가 가게 페이지에서 내 방식으로 제안한다. 열린 오퍼가 없으면 새 오퍼(판본 1은 가게의 모집 조건, 판본 2가 이 제안)를 만들고, 내 차례인 열린 오퍼가 있으면 다음 판본을 낸다.',
  })
  @ApiCreatedResponse({ type: StoreProposalResultModel })
  proposeToStore(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: StoreProposalDto,
  ): Promise<StoreProposalResultModel> {
    return this.offers.proposeToStore(user.userId, id, dto);
  }

  @Post('offers/:id/end')
  @HttpCode(200)
  @ApiOperation({ operationId: 'endOffer' })
  @ApiOkResponse({ type: EndedOfferModel })
  end(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: EndOfferDto,
  ): Promise<EndedOfferModel> {
    return this.offers.end(user.userId, id, dto.reason);
  }

  @Post('offers/:id/decline')
  @HttpCode(200)
  @ApiOperation({ operationId: 'declineOffer' })
  // 본문은 없어도 된다(설계 3.3): 이유 없이 부르는 옛 앱이 그대로 되고, 생성 클라이언트도 이유를 선택 인자로 받는다.
  @ApiBody({ type: DeclineOfferDto, required: false })
  @ApiOkResponse({ type: ReceivedOfferModel })
  decline(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: DeclineOfferDto,
  ): Promise<ReceivedOfferModel> {
    return this.offers.decline(user.userId, id, dto.reason ?? 'NO_REASON');
  }

  @Post('offers/:id/conversation')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'openOfferConversation',
    description:
      '제안 상세의 "대화하기". 이 오퍼의 대화방을 돌려준다(당사자만, 아니면 404). 몇 번 불러도 같은 방이다. 방이 없는 옛 오퍼면 이때 만들고, 이미 끝난 제안이면 읽기만 되는 닫힌 방으로 만든다.',
  })
  @ApiOkResponse({ type: OfferConversationModel })
  openConversation(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<OfferConversationModel> {
    return this.offers.openConversation(user.userId, id);
  }

  @Post('offers/:id/seen')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'markOfferSeen',
    description:
      '받는 쪽이 제안 상세에서 최신 판본을 화면에 띄웠을 때 부른다("상대가 봤어요"). 당사자가 아니면 404. 당사자에게는 늘 204이고, 내 차례인 열린 제안의 최신 판본일 때만 기록한다(그 밖에는 조용히 무시).',
  })
  @ApiNoContentResponse()
  async markSeen(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: MarkSeenDto,
  ): Promise<void> {
    await this.offers.markSeen(user.userId, id, dto.version);
  }

  @Post('offers/:id/undo-decline')
  @HttpCode(200)
  @ApiOperation({ operationId: 'undoDeclineOffer' })
  @ApiOkResponse({ type: ReceivedOfferModel })
  undoDecline(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ReceivedOfferModel> {
    return this.offers.undoDecline(user.userId, id);
  }

  @Get('stores/me/summary')
  @ApiOperation({ operationId: 'getMyStoreSummary' })
  @ApiOkResponse({ type: StoreHomeSummaryModel })
  getMyStoreSummary(
    @CurrentUser() user: AuthUser,
  ): Promise<StoreHomeSummaryModel> {
    return this.offers.getHomeSummary(user.userId);
  }
}
