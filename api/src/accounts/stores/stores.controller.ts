import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { AdvanceOnboardingDto } from './dto/advance-onboarding.dto';
import { AnalyzeLinksDto } from './dto/analyze-links.dto';
import { CreateFromNaverDto } from './dto/create-from-naver.dto';
import { NaverPlaceCandidateModel } from './dto/naver-place-candidate.model';
import { NaverSearchQueryDto } from './dto/naver-search-query.dto';
import { FindBranchesQueryDto, ManualStoreDto } from './dto/manual-store.dto';
import {
  AnalyzeStoreLinksResultModel,
  MyStoreModel,
} from './dto/my-store.model';
import { StoreBranchModel } from './dto/store-branch.model';
import { SetDefaultTermsDto } from './dto/set-default-terms.dto';
import { StoreDetailModel, StoreSummaryModel } from './dto/store-public.model';
import { TrialInfoDto } from './dto/trial-info.dto';
import { UpdateStoreDto } from './dto/update-store.dto';
import { StoresService } from './stores.service';

// "me" 경로는 ":id"보다 위에 둬야 "me"가 가게 ID로 읽히지 않는다.
@ApiBearerAuth()
@Controller('stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}

  @Post('me/analyze')
  @HttpCode(200)
  @ApiOperation({ operationId: 'analyzeMyStoreLinks' })
  @ApiOkResponse({ type: AnalyzeStoreLinksResultModel })
  analyze(
    @CurrentUser() user: AuthUser,
    @Body() dto: AnalyzeLinksDto,
  ): Promise<AnalyzeStoreLinksResultModel> {
    return this.stores.analyze(user.userId, dto.links);
  }

  @Post('me/manual')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createMyStoreManually' })
  @ApiOkResponse({ type: MyStoreModel })
  createManually(
    @CurrentUser() user: AuthUser,
    @Body() dto: ManualStoreDto,
  ): Promise<MyStoreModel> {
    return this.stores.createManually(user.userId, dto);
  }

  @Get('me/naver-search')
  @ApiOperation({
    operationId: 'searchNaverPlaces',
    description:
      '네이버 지역 검색으로 가게 후보를 최대 5곳 찾는다. 사용자당 분당 10회, 넘으면 429.',
  })
  @ApiOkResponse({ type: [NaverPlaceCandidateModel] })
  searchNaver(
    @CurrentUser() user: AuthUser,
    @Query() query: NaverSearchQueryDto,
  ): Promise<NaverPlaceCandidateModel[]> {
    return this.stores.searchNaver(user.userId, query);
  }

  @Post('me/from-naver')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'createMyStoreFromNaver',
    description:
      '고른 후보(placeKey)로 등록 중인 가게를 만든다. 서버가 다시 찾아 확인한다. 다른 계정이 이미 공개한 가게면 409(details.reason=PLACE_TAKEN).',
  })
  @ApiOkResponse({ type: MyStoreModel })
  createFromNaver(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateFromNaverDto,
  ): Promise<MyStoreModel> {
    return this.stores.createFromNaver(user.userId, dto);
  }

  @Get('me/branches')
  @ApiOperation({ operationId: 'findMyStoreBranches' })
  @ApiOkResponse({ type: [StoreBranchModel] })
  findBranches(
    @CurrentUser() user: AuthUser,
    @Query() query: FindBranchesQueryDto,
  ): Promise<StoreBranchModel[]> {
    return this.stores.findBranches(user.userId, query.name);
  }

  @Get('me')
  @ApiOperation({ operationId: 'getMyStore' })
  @ApiOkResponse({ type: MyStoreModel })
  getMine(@CurrentUser() user: AuthUser): Promise<MyStoreModel> {
    return this.stores.getMine(user.userId);
  }

  @Patch('me')
  @HttpCode(200)
  @ApiOperation({ operationId: 'updateMyStore' })
  @ApiOkResponse({ type: MyStoreModel })
  update(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateStoreDto,
  ): Promise<MyStoreModel> {
    return this.stores.update(user.userId, dto);
  }

  @Post('me/onboarding-step')
  @HttpCode(200)
  @ApiOperation({ operationId: 'advanceMyStoreOnboarding' })
  @ApiOkResponse({ type: MyStoreModel })
  advanceOnboarding(
    @CurrentUser() user: AuthUser,
    @Body() dto: AdvanceOnboardingDto,
  ): Promise<MyStoreModel> {
    return this.stores.advanceOnboarding(user.userId, dto.step);
  }

  @Put('me/default-terms')
  @HttpCode(200)
  @ApiOperation({ operationId: 'setMyStoreDefaultTerms' })
  @ApiOkResponse({ type: MyStoreModel })
  setDefaultTerms(
    @CurrentUser() user: AuthUser,
    @Body() dto: SetDefaultTermsDto,
  ): Promise<MyStoreModel> {
    return this.stores.setDefaultTerms(user.userId, dto);
  }

  @Put('me/trial-info')
  @HttpCode(200)
  @ApiOperation({ operationId: 'putMyStoreTrialInfo' })
  @ApiOkResponse({ type: MyStoreModel })
  putTrialInfo(
    @CurrentUser() user: AuthUser,
    @Body() dto: TrialInfoDto,
  ): Promise<MyStoreModel> {
    return this.stores.putTrialInfo(user.userId, dto);
  }

  @Delete('me/trial-info')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteMyStoreTrialInfo' })
  @ApiNoContentResponse()
  deleteTrialInfo(@CurrentUser() user: AuthUser): Promise<void> {
    return this.stores.deleteTrialInfo(user.userId);
  }

  @Post('me/trial-info/snooze')
  @HttpCode(204)
  @ApiOperation({ operationId: 'snoozeMyStoreTrialCompare' })
  @ApiNoContentResponse()
  snoozeTrialCompare(@CurrentUser() user: AuthUser): Promise<void> {
    return this.stores.snoozeTrialCompare(user.userId);
  }

  @Post('me/trial-info/hint-seen')
  @HttpCode(204)
  @ApiOperation({ operationId: 'markMyStoreTrialHintSeen' })
  @ApiNoContentResponse()
  markTrialHintSeen(@CurrentUser() user: AuthUser): Promise<void> {
    return this.stores.markTrialHintSeen(user.userId);
  }

  @Post('me/publish')
  @HttpCode(200)
  @ApiOperation({ operationId: 'publishMyStore' })
  @ApiOkResponse({ type: MyStoreModel })
  publish(@CurrentUser() user: AuthUser): Promise<MyStoreModel> {
    return this.stores.publish(user.userId);
  }

  @Get()
  @ApiOperation({ operationId: 'listPublishedStores' })
  @ApiOkResponse({ type: [StoreSummaryModel] })
  list(@CurrentUser() user: AuthUser): Promise<StoreSummaryModel[]> {
    return this.stores.listPublished(user.userId);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getPublishedStore' })
  @ApiOkResponse({ type: StoreDetailModel })
  getPublished(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<StoreDetailModel> {
    return this.stores.getPublished(user.userId, id);
  }
}
