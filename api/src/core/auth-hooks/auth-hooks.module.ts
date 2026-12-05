import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { AuthHooksController } from './auth-hooks.controller';
import { AuthHooksService } from './auth-hooks.service';

// Supabase Auth가 우리 서버를 부르는 훅(Send SMS Hook). 로그인한 사용자의 요청이 아니라 Auth 서버의 호출이다.
@Module({
  imports: [IntegrationsModule],
  controllers: [AuthHooksController],
  providers: [AuthHooksService],
})
export class AuthHooksModule {}
