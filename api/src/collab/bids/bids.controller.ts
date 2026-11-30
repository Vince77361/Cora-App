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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { BidsService } from './bids.service';
import { BidBudgetModel } from './dto/bid-budget.model';
import { BidCandidateModel } from './dto/bid-candidate.model';
import { BidCandidatesQueryDto } from './dto/bid-candidates-query.dto';
import { PassBidDto } from './dto/pass-bid.dto';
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
}
