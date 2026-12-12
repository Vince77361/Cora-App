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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import type { ConnectPlatform } from '../../core/integrations/platform-metrics';
import { CompleteSnsConnectDto } from './dto/complete-sns-connect.dto';
import { SnsConnectUrlModel } from './dto/sns-connect-url.model';
import { SnsConnectionModel } from './dto/sns-connection.model';
import { SnsConnectionsService } from './sns-connections.service';
import type { SnsConnectionSummary } from './sns-connections.service';
import { SnsPlatformPathPipe } from './sns-platform-path.pipe';

const PLATFORM_PARAM = {
  name: 'platform',
  description: '`instagram`, `tiktok` 또는 `threads`. 그 밖은 404.',
  schema: { type: 'string', enum: ['instagram', 'tiktok', 'threads'] },
} as const;

// 응답 모델은 필드를 하나씩 골라 만든다: 서비스 반환값에 필드가 늘어도 그대로 새지 않게.
function toModel(c: SnsConnectionSummary): SnsConnectionModel {
  return {
    platform: c.platform,
    handle: c.handle,
    status: c.status,
    connectedAt: c.connectedAt.toISOString(),
  };
}

@ApiBearerAuth()
@Controller('sns/connections')
export class SnsConnectionsController {
  constructor(private readonly connections: SnsConnectionsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listSnsConnections',
    summary: '내 인스타그램·틱톡·스레드 연결 목록(해제된 연결은 빠진다)',
  })
  @ApiOkResponse({ type: [SnsConnectionModel] })
  async list(@CurrentUser() user: AuthUser): Promise<SnsConnectionModel[]> {
    const rows = await this.connections.listMine(user.userId);
    return rows.map(toModel);
  }

  @Post(':platform/connect')
  @HttpCode(200)
  @ApiOperation({ operationId: 'beginSnsConnect' })
  @ApiParam(PLATFORM_PARAM)
  @ApiOkResponse({ type: SnsConnectUrlModel })
  async begin(
    @CurrentUser() user: AuthUser,
    @Param('platform', new SnsPlatformPathPipe()) platform: ConnectPlatform,
  ): Promise<SnsConnectUrlModel> {
    const { connectUrl } = await this.connections.begin(user.userId, platform);
    return { connectUrl };
  }

  @Post(':platform/connect/complete')
  @HttpCode(200)
  @ApiOperation({ operationId: 'completeSnsConnect' })
  @ApiParam(PLATFORM_PARAM)
  @ApiOkResponse({ type: SnsConnectionModel })
  async complete(
    @CurrentUser() user: AuthUser,
    @Param('platform', new SnsPlatformPathPipe()) platform: ConnectPlatform,
    @Body() dto: CompleteSnsConnectDto,
  ): Promise<SnsConnectionModel> {
    return toModel(
      await this.connections.complete(user.userId, platform, {
        code: dto.code,
        state: dto.state,
      }),
    );
  }

  @Delete(':platform')
  @HttpCode(204)
  @ApiOperation({ operationId: 'disconnectSns' })
  @ApiParam(PLATFORM_PARAM)
  @ApiNoContentResponse()
  disconnect(
    @CurrentUser() user: AuthUser,
    @Param('platform', new SnsPlatformPathPipe()) platform: ConnectPlatform,
  ): Promise<void> {
    return this.connections.disconnect(user.userId, platform);
  }
}
