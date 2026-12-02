import { Injectable } from '@nestjs/common';
import { AppError } from '../../core/common/errors/app-error';
import { CreatorsService } from '../../accounts/creators/creators.service';
import { PrinciplesService } from '../../accounts/principles/principles.service';
import { StoresService } from '../../accounts/stores/stores.service';
import { UsersService } from '../../accounts/users/users.service';
import { VisibilityService } from '../../accounts/visibility/visibility.service';
import { creatorTags } from '../../core/common/creator-tags';
import { CreatorPublicProfileModel } from './dto/card-details.model';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 카드를 눌러 읽는 상세(사장님이 보는 크리에이터 공개 프로필).
// 보이지 않는 것은 없는 것과 같게 404다.
@Injectable()
export class CardDetailsService {
  constructor(
    private readonly users: UsersService,
    private readonly stores: StoresService,
    private readonly creators: CreatorsService,
    private readonly principles: PrinciplesService,
    private readonly visibility: VisibilityService,
  ) {}

  // 사장님이 크리에이터를 눌러 읽는 공개 프로필. 보이는지는 공통 가시성(본인, 차단, 그 업종을 피함)만 따른다:
  // 프로필은 추천 카드가 아니라 사람의 공개 정보라서, 내가 넘긴 크리에이터도 지원자·저장함 어디에서 열어도 같게 열린다(설계 Ruling 18).
  // 그래서 내 결정 저장소는 읽지 않는다. 보이지 않는 것은 없는 것과 같게 404라 존재 여부가 새지 않는다.
  async getCreatorProfile(
    userId: string,
    creatorId: string,
  ): Promise<CreatorPublicProfileModel> {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 볼 수 있어요.');
    }
    const store = await this.stores.requireMyStore(userId);
    const visible =
      UUID.test(creatorId) &&
      (await this.visibility.creatorVisibleTo(creatorId, {
        userId,
        kind: 'STORE',
        industry: store.industry,
      }));
    const source = visible
      ? await this.creators.getPublicProfile(creatorId)
      : null;
    if (!source) throw this.notFound('크리에이터');
    // 꼬리표는 카드와 같은 함수(creatorTags)로 만든다. 크리에이터에게 협업 원칙이 없어도 프로필이 열리고 원칙 꼬리표만 빈다.
    const principles = await this.principles.find(creatorId);
    return {
      creatorId: source.userId,
      displayName: source.displayName,
      photoUrl: source.photoUrl,
      instagramHandle: source.instagramHandle,
      followers: source.followers,
      contentFocus: source.contentFocus,
      nationwide: source.nationwide,
      regionSido: source.regionSido,
      regionSigungu: source.regionSigungu,
      tags: creatorTags(source.customTags, principles),
      bio: source.bio,
      blogUrl: source.blogUrl,
      posts: source.posts,
    };
  }

  private notFound(label: string): AppError {
    return new AppError('NOT_FOUND', `${label}를 찾을 수 없어요.`);
  }
}
