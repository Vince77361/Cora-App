import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { CollaborationEndingsService } from './collaboration-endings.service';
import { KeepRepository } from './keep.repository';

// 보관함. 협업이 끝나면 양쪽에 줄을 만드는 CollaborationEndingsService를 내보낸다.
// collaborations 모듈을 import하지 않는다(협업을 끝내는 모듈들이 이 모듈을 import하므로 순환이 생긴다).
@Module({
  imports: [JobsModule],
  providers: [KeepRepository, CollaborationEndingsService],
  exports: [CollaborationEndingsService],
})
export class KeepModule {}
