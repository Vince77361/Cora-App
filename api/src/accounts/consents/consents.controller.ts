import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { CurrentUser } from '../../core/auth/current-user.decorator';
import type { AuthUser } from '../../core/auth/current-user.decorator';
import { ConsentsService } from './consents.service';
import { RecordConsentsDto } from './dto/record-consents.dto';

@ApiBearerAuth()
@Controller('me/consents')
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Post()
  @HttpCode(204)
  @ApiOperation({ operationId: 'recordConsents' })
  @ApiNoContentResponse({ description: '현재 버전의 동의를 기록했다.' })
  @ApiConflictResponse({
    description:
      '보낸 약관·방침 버전이 서버의 현재 버전과 다르다(details.reason=CONSENT_VERSION_MISMATCH). 앱은 /config를 다시 읽는다.',
  })
  async record(
    @CurrentUser() user: AuthUser,
    @Body() dto: RecordConsentsDto,
  ): Promise<void> {
    await this.consents.record(user.userId, dto);
  }
}
