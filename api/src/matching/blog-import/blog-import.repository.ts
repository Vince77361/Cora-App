import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

// 크리에이터 프로필의 블로그 아이디와 본인 확인 열.
export interface BlogVerificationState {
  naverBlogId: string | null;
  naverBlogVerifyCode: string | null;
  naverBlogVerifiedAt: Date | null;
}

// 블로그 가져오기가 읽고 쓰는 것은 creator_profiles의 확인 열 둘뿐이다(블로그 아이디 자체는 PUT /creators/me가 바꾼다).
@Injectable()
export class BlogImportRepository {
  constructor(private readonly prisma: PrismaService) {}

  // 지워진 프로필은 없는 것으로 본다.
  findState(userId: string): Promise<BlogVerificationState | null> {
    return this.prisma.creatorProfile.findFirst({
      where: { userId, deletedAt: null },
      select: {
        naverBlogId: true,
        naverBlogVerifyCode: true,
        naverBlogVerifiedAt: true,
      },
    });
  }

  // 코드가 아직 없고 블로그 아이디가 읽은 그대로일 때만 쓴다. 두 기기에서 동시에 불러도 먼저 쓴 코드 하나만 남는다.
  async saveCodeIfMissing(
    userId: string,
    blogId: string,
    code: string,
  ): Promise<void> {
    await this.prisma.creatorProfile.updateMany({
      where: {
        userId,
        deletedAt: null,
        naverBlogId: blogId,
        naverBlogVerifyCode: null,
      },
      data: { naverBlogVerifyCode: code },
    });
  }

  // RSS를 읽는 사이 아이디가 바뀌었으면(그 저장이 확인 열을 지웠으면) 쓰지 않고 false다.
  // 확인은 그 아이디·그 코드에 대한 것이라 둘 다 그대로일 때만 시각을 남긴다.
  async markVerified(
    userId: string,
    blogId: string,
    code: string,
    at: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.creatorProfile.updateMany({
      where: {
        userId,
        deletedAt: null,
        naverBlogId: blogId,
        naverBlogVerifyCode: code,
      },
      data: { naverBlogVerifiedAt: at },
    });
    return count > 0;
  }
}
