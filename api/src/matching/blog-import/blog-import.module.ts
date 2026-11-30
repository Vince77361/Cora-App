import { Module } from '@nestjs/common';
import { CreatorsModule } from '../../accounts/creators/creators.module';
import { IntegrationsModule } from '../../core/integrations/integrations.module';
import { UsersModule } from '../../accounts/users/users.module';
import { BlogImportLimits } from './blog-import-limits';
import { BlogImportController } from './blog-import.controller';
import { BlogImportRepository } from './blog-import.repository';
import { BlogImportService } from './blog-import.service';

// 블로그 RSS 사진 가져오기(설계 Ruling 27). 바깥 호출(BlogFeedPort)을 creators 모듈 밖에 둔다.
// 남은 칸·한 줄 규칙은 creators의 FeaturedPostsService로 읽는다(인스타 가져오기와 같은 방식).
// BlogImportLimits는 이 모듈 안의 싱글턴이라 사용자별 횟수·블로그별 캐시가 요청 사이에 이어진다.
@Module({
  imports: [IntegrationsModule, UsersModule, CreatorsModule],
  controllers: [BlogImportController],
  providers: [BlogImportService, BlogImportRepository, BlogImportLimits],
})
export class BlogImportModule {}
