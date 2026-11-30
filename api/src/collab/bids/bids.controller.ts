import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { SentOfferModel } from '../offers/dto/sent-offer.model';
import { BidsService } from './bids.service';
import { BidBudgetModel } from './dto/bid-budget.model';
import { BidCandidateModel } from './dto/bid-candidate.model';
import { BidCandidatesQueryDto } from './dto/bid-candidates-query.dto';
import { BidResultsModel } from './dto/bid-results.model';
import { PassBidDto } from './dto/pass-bid.dto';
import { PlaceBidDto } from './dto/place-bid.dto';
import { SetBidBudgetDto } from './dto/set-bid-budget.dto';

// 빠른 입찰(B4). 모든 끝점은 광고주 계정만 쓰고(403), 가게가 공개되지 않았으면 409다.
@ApiBearerAuth()
@Controller('bids')
export class BidsController {
  constructor(private readonly bids: BidsService) {}

  @Get('budget')
  @ApiOperation({
    operationId: 'getBidBudget',
    summary: '이번 주(한국 시간 월요일 0시 시작) 입찰 예산과 쓴 금액.',
  })
  @ApiOkResponse({ type: BidBudgetModel })
  getBudget(@CurrentUser() user: AuthUser): Promise<BidBudgetModel> {
    return this.bids.getBudget(user.userId);
  }

  @Put('budget')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'setBidBudget',
    summary:
      '이번 주 입찰 예산을 정하거나 바꾼다. 30,000~10,000,000원, 10,000원 단위(아니면 400). 이미 쓴 금액보다 적으면 409.',
  })
  @ApiOkResponse({ type: BidBudgetModel })
  setBudget(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetBidBudgetDto,
  ): Promise<BidBudgetModel> {
    return this.bids.setBudget(user.userId, dto.amount);
  }

  @Get('candidates')
  @ApiOperation({
    operationId: 'listBidCandidates',
    summary:
      '이번 주 입찰 후보(최대 20명). 가까운 지역 → 받고 싶은 분야 일치 → 대표 게시물을 최근에 올린 순.',
  })
  @ApiOkResponse({ type: [BidCandidateModel] })
  listCandidates(
    @CurrentUser() user: AuthUser,
    @Query() query: BidCandidatesQueryDto,
  ): Promise<BidCandidateModel[]> {
    return this.bids.listCandidates(user.userId, query.first);
  }

  @Post('passes')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'passBidCandidate',
    summary:
      '이번 주 후보에서 크리에이터를 넘긴다. 다음 주에 다시 나온다. 이미 넘겼으면 그대로 204.',
  })
  @ApiNoContentResponse()
  async pass(
    @CurrentUser() user: AuthUser,
    @Body() dto: PassBidDto,
  ): Promise<void> {
    await this.bids.pass(user.userId, dto.creatorId);
  }

  @Post()
  @ApiOperation({
    operationId: 'placeBid',
    summary:
      '크리에이터에게 입찰을 보낸다(조회수 수당, 상한 = 입찰 금액, 응답 기한 2일). 금액이 30,000·50,000·100,000원이 아니면 400, ' +
      '이번 주 예산이 없으면 409(details.reason BUDGET_MISSING), 후보가 아니면 404, ' +
      '남은 예산을 넘으면 409(details.reason BUDGET_EXCEEDED, details.remaining), 열린 오퍼가 있으면 409.',
  })
  @ApiCreatedResponse({ type: SentOfferModel })
  place(
    @CurrentUser() user: AuthUser,
    @Body() dto: PlaceBidDto,
  ): Promise<SentOfferModel> {
    return this.bids.placeBid(user.userId, dto.creatorId, dto.amount);
  }

  @Get('results')
  @ApiOperation({
    operationId: 'listBidResults',
    summary:
      '이번 주에 보낸 입찰과 결과 숫자(수락·대기·거절). 최근에 보낸 순. 거절 이유는 싣지 않는다.',
  })
  @ApiOkResponse({ type: BidResultsModel })
  listResults(@CurrentUser() user: AuthUser): Promise<BidResultsModel> {
    return this.bids.listResults(user.userId);
  }
}
