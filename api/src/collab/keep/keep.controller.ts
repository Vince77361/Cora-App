import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { KeepEntriesQueryDto } from './dto/keep-entries-query.dto';
import { KeepEntryModel, ReconnectGreetingModel } from './dto/keep-entry.model';
import { UpdateKeepEntryDto } from './dto/update-keep-entry.dto';
import { KeepService } from './keep.service';

@ApiBearerAuth()
@Controller('keep-entries')
export class KeepController {
  constructor(private readonly keep: KeepService) {}

  @Get()
  @ApiOperation({
    operationId: 'listKeepEntries',
    summary:
      '내 보관함(끝난 협업). 내 줄만, 끝난 지 최근인 것부터. tab으로 전체·완료한 협업·무산된 상대를 거른다.',
  })
  @ApiOkResponse({ type: [KeepEntryModel] })
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: KeepEntriesQueryDto,
  ): Promise<KeepEntryModel[]> {
    return this.keep.list(user.userId, query.tab ?? 'all');
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateKeepEntry',
    summary:
      '내 보관함 줄의 다음에 가능한 날과 희망 제작비를 고친다(완료한 줄도 된다). 남의 줄은 404.',
  })
  @ApiOkResponse({ type: KeepEntryModel })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateKeepEntryDto,
  ): Promise<KeepEntryModel> {
    return this.keep.update(user.userId, id, body);
  }

  @Post(':id/greeting')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'createReconnectGreeting',
    summary:
      '재협업 인사 글을 만든다. 글만 돌려주고 메시지는 보내지 않는다(대화방 입력란에 넣고 보내기는 본인이 누른다). 대화방이 닫혔으면 409, 하루(한국 날짜) 10번을 넘으면 429, 글을 만들지 못하면 409.',
  })
  @ApiOkResponse({ type: ReconnectGreetingModel })
  createGreeting(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ReconnectGreetingModel> {
    return this.keep.createGreeting(user.userId, id);
  }
}
