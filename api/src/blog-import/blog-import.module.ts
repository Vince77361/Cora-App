import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { UsersModule } from '../users/users.module';
import { BlogImportController } from './blog-import.controller';
import { BlogImportRepository } from './blog-import.repository';
import { BlogImportService } from './blog-import.service';

// 블로그 RSS 사진 가져오기(설계 Ruling 27). 바깥 호출(BlogFeedPort)을 creators 모듈 밖에 둔다.
@Module({
  imports: [IntegrationsModule, UsersModule],
  controllers: [BlogImportController],
  providers: [BlogImportService, BlogImportRepository],
})
export class BlogImportModule {}
