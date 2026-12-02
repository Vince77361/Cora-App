import { CreatorCardSource } from '../../accounts/creators/dto/creator-card-source';
import { CreatorSummaryModel } from '../../accounts/creators/dto/creator-profile.model';
import { creatorTags } from '../../core/common/creator-tags';
import { PrinciplesModel } from '../../accounts/principles/dto/principles.model';
import { StoreCreatorCardModel } from './dto/recommendation-cards.model';

// 아래 변환은 응답에 나갈 값을 하나씩 고른다. Prisma 행을 그대로 펼치지 않는다
// (넘김 기록이 응답에 새지 않게 하려는 것이다).

// 광고주의 카드. 협업 원칙이 없으면 원칙 꼬리표만 빠지고(자유 꼬리표는 남는다) 카드는 그대로 나온다(공통 모델 14장).
export function toStoreCreatorCard(
  source: CreatorCardSource,
  summary: CreatorSummaryModel,
  p: PrinciplesModel | null,
): StoreCreatorCardModel {
  return {
    creatorId: source.userId,
    displayName: source.displayName,
    contentFocus: summary.contentFocus,
    followers: summary.followers,
    headline: source.headline,
    photoUrl: source.photoUrl,
    posts: source.posts,
    tags: creatorTags(source.customTags, p),
  };
}
