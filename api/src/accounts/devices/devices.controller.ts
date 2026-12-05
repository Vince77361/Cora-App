import { Body, Controller, Delete, HttpCode, Param, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { DevicesService } from './devices.service';
import { RegisterDeviceDto } from './dto/register-device.dto';

@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Put()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'registerDevice',
    summary:
      '푸시 기기 토큰을 등록한다. 같은 토큰이 다른 사용자에게 있으면 지금 사용자로 옮긴다. 로그인 뒤와 토큰이 바뀔 때 부른다.',
  })
  @ApiNoContentResponse({ description: '등록했다.' })
  async register(
    @CurrentUser() user: AuthUser,
    @Body() dto: RegisterDeviceDto,
  ): Promise<void> {
    await this.devices.register(user.userId, dto);
  }

  @Delete(':token')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'unregisterDevice',
    summary:
      '내 기기 토큰의 등록을 푼다. 없거나 남의 것이어도 204다. 동의 전에도 열려 있다(동의 없이 로그아웃할 수 있어야 한다).',
  })
  @ApiNoContentResponse({ description: '풀었다(원래 없어도 같다).' })
  async unregister(
    @CurrentUser() user: AuthUser,
    @Param('token') token: string,
  ): Promise<void> {
    await this.devices.unregister(user.userId, token);
  }
}
