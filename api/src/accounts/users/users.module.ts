import { Module } from '@nestjs/common';
import { ConsentsModule } from '../consents/consents.module';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [ConsentsModule],
  controllers: [UsersController],
  providers: [UsersService, UsersRepository],
  // 다른 모듈은 UsersService만 쓴다(역할 확인).
  exports: [UsersService],
})
export class UsersModule {}
