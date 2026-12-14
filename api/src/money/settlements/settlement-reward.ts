import { Collaboration, Prisma } from '@prisma/client';
import { countUnitOf, CountUnit } from '../../core/common/count-unit';
import { AppError } from '../../core/common/errors/app-error';
import { readTerms, RewardTerms } from '../../accounts/stores/reward-terms';
import { SettlementsRepository } from './settlements.repository';

// 정산이 읽는 보상. 고정 현금, 단가, 상한과 세는 단위다(최대 현금 부담과 수수료는 reward-terms의 순수 함수가 만든다).
// 단위는 형식에서 나온다: 블로그 글은 CLICK(단가는 원/클릭), 나머지는 VIEW(단가는 1,000회당 원). settleReward에 그대로 넘긴다.
export type SettlementReward = Pick<
  RewardTerms,
  'fixedCash' | 'viewRatePerThousand' | 'perViewCap'
> & { unit: CountUnit };

// 협업의 보상을 읽는 단 한 곳. 정산·조회 자료 확인·운영 명령이 모두 여기서 읽는다.
// 가게 오퍼가 수락할 때 협업에 남긴 조건 사본(readTerms)을 읽는다.
// 읽을 수 없는 사본은 던진다: 잘못 읽은 금액으로 돈을 움직이는 것보다 멈추는 편이 낫다.
// 브랜드 계약은 읽을 조건 사본이 없어(terms 칸이 비어 있다) 돈을 움직이지 않도록 409로 막는다.
// 서명(repository, tx, 비동기)은 정산·조회 자료 확인·운영 명령의 호출을 바꾸지 않으려고 그대로 둔다.
// eslint-disable-next-line @typescript-eslint/require-await
export async function rewardOf(
  collaboration: Pick<Collaboration, 'id' | 'kind' | 'terms'>,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  repository: Pick<SettlementsRepository, 'findConcludedContractSnapshot'>,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tx?: Prisma.TransactionClient,
): Promise<SettlementReward> {
  if (collaboration.kind !== 'BRAND_CONTRACT') {
    const terms = readTerms(collaboration.terms);
    return {
      fixedCash: terms.fixedCash,
      viewRatePerThousand: terms.viewRatePerThousand,
      perViewCap: terms.perViewCap,
      unit: countUnitOf(terms.format),
    };
  }
  throw new AppError('CONFLICT', '정산할 수 있는 협업이 아니에요.');
}
