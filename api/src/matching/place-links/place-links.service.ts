import { Injectable, Logger } from '@nestjs/common';
import type { PlaceLinkSource, Prisma, StorePlaceLink } from '@prisma/client';
import { UsersService } from '../../accounts/users/users.service';
import { Clock } from '../../core/common/clock';
import { AppError } from '../../core/common/errors/app-error';
import type { PlaceRef } from '../../core/integrations/post-place-ref/post-place-ref.port';
import { PendingPlaceLinksModel } from './dto/pending-place-links.model';
import { PlaceLinkCardModel } from './dto/place-link-card.model';
import { nameCore } from './place-normalize';
import { PlaceLinksRepository } from './place-links.repository';
import { canonicalReviewPostUrl } from './post-url-key';
import type { PlaceLinkRow } from './place-links.repository';
import { scorePlace } from './place-score';
import type { PlaceAnchor, PlaceDecision } from './place-score';

// 가게 모듈이 이 두 타입을 쓴다. 다른 모듈의 내부 파일을 import하지 않도록 서비스 파일에서 다시 내보낸다.
export { PlaceLinkCardModel };
export type { PlaceAnchor };

export type PlaceMatchResult = {
  result: 'AUTO' | 'CONFIRM' | 'NONE';
  linkId: string | null;
};

export type OwnerMapLinkResult = 'LINKED' | 'CLEARED' | 'CONFLICT';

export type PlaceLinkAnswer = 'confirm' | 'reject' | 'unlink';

const PENDING_LIMIT = 20;
// 이름 핵심이 같은 다른 공개 가게를 찾을 때 DB에서 거를 접두 길이. 핵심 비교는 읽은 뒤에 한다.
const SAME_NAME_PREFIX = 2;

const ALREADY_ANSWERED = '이미 답한 확인이에요.';
const LINKED_ELSEWHERE = '다른 가게에 이미 연결된 곳이에요.';
const CANNOT_UNLINK = '이 연결은 여기서 뗄 수 없어요.';
const LINK_NOT_FOUND = '연결을 찾을 수 없어요.';
const CANNOT_REVOKE = '연결됨·대기 상태인 연결만 해제할 수 있어요.';
const STORE_NOT_FOUND = '가게를 찾을 수 없어요.';
const INVALID_POST_URL =
  '게시글 주소를 알아볼 수 없어요. 네이버 블로그나 티스토리 글 주소를 넣어 주세요.';

type LinkKey = { source: PlaceLinkSource; externalId: string };

// 카드 하나의 판정. ID 단계로 맞은 것과 점수로 맞은 것을 나눠 P14의 순서(ID AUTO → 점수 AUTO → CONFIRM)를 지킨다.
type Candidate =
  | { kind: 'ID_AUTO'; link: StorePlaceLink }
  | {
      kind: 'SCORE';
      key: LinkKey;
      decision: PlaceDecision;
      score: number;
    };

function keyOf(ref: PlaceRef, postUrl: string): LinkKey {
  return ref.source !== null && ref.externalId !== null
    ? { source: ref.source, externalId: ref.externalId }
    : { source: 'POST_URL', externalId: postUrl };
}

// signals는 Json 칸이라 모양을 믿지 않고 카드에 필요한 두 값만 문자열일 때 꺼낸다.
function signalText(
  signals: StorePlaceLink['signals'],
  field: 'refName' | 'refAddress',
): string | null {
  if (signals === null || typeof signals !== 'object' || Array.isArray(signals))
    return null;
  const value = signals[field];
  return typeof value === 'string' ? value : null;
}

function rowOf(link: StorePlaceLink): PlaceLinkRow {
  return {
    storeId: link.storeId,
    source: link.source,
    externalId: link.externalId,
    method: link.method,
    status: link.status,
    score: link.score,
    signals: link.signals as PlaceLinkRow['signals'],
    evidenceUrl: link.evidenceUrl,
    confirmedBy: link.confirmedBy,
    confirmedAt: link.confirmedAt,
  };
}

function toCard(
  link: StorePlaceLink,
  storeName: string | null,
): PlaceLinkCardModel | null {
  // 운영자가 해제한 줄은 사장님에게 카드로 보이지 않는다.
  if (link.status === 'REVOKED') return null;
  return {
    id: link.id,
    status: link.status,
    refName: signalText(link.signals, 'refName'),
    refAddress: signalText(link.signals, 'refAddress'),
    // 지도 링크로 연결된 줄처럼 근거 글이 없으면 빈 문자열이다. 카드는 대기 줄에만 뜨므로 실제로는 거의 없다.
    postUrl: link.evidenceUrl ?? '',
    storeName: storeName ?? '가게',
  };
}

// 게시글이 가리키는 장소를 광고주 가게에 맞추고 연결을 저장한다(설계 4장, 6장, 7장).
@Injectable()
export class PlaceLinksService {
  private readonly logger = new Logger(PlaceLinksService.name);

  constructor(
    private readonly links: PlaceLinksRepository,
    private readonly users: UsersService,
    private readonly clock: Clock,
  ) {}

  // 글 하나의 장소 정보들을 가게에 맞춘다. 결과와 줄은 늘 하나뿐이다(P14).
  async matchPost(input: {
    anchor: PlaceAnchor;
    refs: PlaceRef[];
    postUrl: string;
  }): Promise<PlaceMatchResult> {
    const { anchor, refs } = input;
    // 글 주소는 같은 글이 어떤 꼴로 와도 같은 키가 되게 맞춘다(4.3). 맞출 수 없으면 판정하지 않는다.
    // evidenceUrl은 사장님이 넣은 주소를 그대로 둔다(`글 보기`용).
    const postUrl = input.postUrl;
    const postKey = canonicalReviewPostUrl(postUrl);
    if (postKey === null) return { result: 'NONE', linkId: null };
    // 이 가게가 아니라고 한 글(POST_URL 줄이 REJECTED·REVOKED)은 지도 카드가 새로 보여도 다시 붙이지 않는다(6.2-2).
    const postRow = await this.links.findByKey(
      anchor.storeId,
      'POST_URL',
      postKey,
    );
    if (postRow?.status === 'REJECTED' || postRow?.status === 'REVOKED') {
      return { result: 'NONE', linkId: null };
    }
    // 프랜차이즈 조회는 점수까지 가는 카드가 있을 때 글 한 번에 한 번만 한다.
    let sameName: Promise<boolean> | null = null;
    const sameNameStoreExists = () => {
      sameName ??= this.sameNameStoreExists(anchor);
      return sameName;
    };

    const candidates: Candidate[] = [];
    for (const ref of refs) {
      const key = keyOf(ref, postKey);
      const existing = await this.links.findByKey(
        anchor.storeId,
        key.source,
        key.externalId,
      );
      if (existing?.status === 'LINKED') {
        // 이미 이 가게에 연결된 ID는 점수 없이 같은 가게다. 새 줄은 만들지 않는다.
        candidates.push({ kind: 'ID_AUTO', link: existing });
        continue;
      }
      // 사람이 아니라고 한 연결을 기계가 되살리지 않는다(P15).
      if (existing?.status === 'REJECTED' || existing?.status === 'REVOKED')
        continue;
      if (
        await this.links.findLinkedElsewhere(
          key.source,
          key.externalId,
          anchor.storeId,
        )
      )
        continue;
      const decision = scorePlace(anchor, ref, {
        sameNameStoreExists: await sameNameStoreExists(),
      });
      if (decision.result === 'NONE') continue;
      candidates.push({
        kind: 'SCORE',
        key,
        decision,
        score: decision.score ?? 0,
      });
    }

    const best = (list: Extract<Candidate, { kind: 'SCORE' }>[]) =>
      list.reduce<Extract<Candidate, { kind: 'SCORE' }> | null>(
        // 같은 점수면 글에서 먼저 나온 카드를 쓴다.
        (top, c) => (top === null || c.score > top.score ? c : top),
        null,
      );
    const scored = candidates.filter(
      (c): c is Extract<Candidate, { kind: 'SCORE' }> => c.kind === 'SCORE',
    );
    const idAuto = candidates.find((c) => c.kind === 'ID_AUTO');
    if (idAuto?.kind === 'ID_AUTO') {
      return { result: 'AUTO', linkId: idAuto.link.id };
    }
    const chosen =
      best(scored.filter((c) => c.decision.result === 'AUTO')) ??
      best(scored.filter((c) => c.decision.result === 'CONFIRM'));
    if (chosen === null) return { result: 'NONE', linkId: null };

    const auto = chosen.decision.result === 'AUTO';
    // 이미 대기 중인 줄이면 점수와 근거만 새 판정으로 바꾸고, 그 줄을 만든 글 주소는 그대로 둔다(P15).
    const existing = await this.links.findByKey(
      anchor.storeId,
      chosen.key.source,
      chosen.key.externalId,
    );
    const saved = await this.links.upsert({
      storeId: anchor.storeId,
      source: chosen.key.source,
      externalId: chosen.key.externalId,
      method: auto ? 'SCORE_AUTO' : 'CONFIRM_CARD',
      status: auto ? 'LINKED' : 'PENDING',
      score: chosen.decision.score,
      signals: chosen.decision.signals,
      evidenceUrl: existing?.evidenceUrl ?? postUrl,
      confirmedBy: null,
      confirmedAt: null,
    });
    if (saved === 'LINKED_ELSEWHERE') return { result: 'NONE', linkId: null };
    return { result: auto ? 'AUTO' : 'CONFIRM', linkId: saved.id };
  }

  // 추적 링크가 가게의 플레이스 페이지로 보낼 때 쓴다. 연결된 네이버 플레이스 ID가 없으면 null이다(그러면 지도 검색으로 보낸다).
  linkedNaverPlaceId(storeId: string): Promise<string | null> {
    return this.links.linkedNaverPlaceId(storeId);
  }

  // A2의 네이버 지도 링크가 바뀌거나 지워졌을 때 가게 서비스가 부른다(4.1).
  // 결과: CLEARED는 연결할 ID가 없어 옛 연결만 해제한 것, LINKED는 연결한 것, CONFLICT는 그 ID가 다른 가게에 이미 연결돼 있어 저장하지 않은 것이다.
  // 부르는 쪽은 CONFLICT면 그 지도 장소의 주소·좌표·전화로 가게 칸을 채우지 않는다(남의 장소 값이 들어오지 않게).
  async setOwnerMapLink(
    storeId: string,
    userId: string,
    naverPlaceId: string | null,
  ): Promise<OwnerMapLinkResult> {
    await this.links.revokeOwnerMapLinks(storeId);
    if (naverPlaceId === null) return 'CLEARED';
    const source: PlaceLinkSource = 'NAVER_PLACE';
    // 사장님이 직접 넣은 링크는 사람이 하는 경로라 거절·해제된 줄도 되살린다(P15).
    const saved = await this.links.upsert({
      storeId,
      source,
      externalId: naverPlaceId,
      method: 'OWNER_LINK',
      status: 'LINKED',
      score: null,
      signals: null,
      evidenceUrl: null,
      confirmedBy: userId,
      confirmedAt: this.clock.now(),
    });
    if (saved === 'LINKED_ELSEWHERE') {
      // 누가 진짜 주인인지는 가리지 않고 저장만 건너뛴다. 운영자가 정리한다. 주소는 남기지 않는다.
      this.logger.warn('place_link_conflict', { storeId, source });
      return 'CONFLICT';
    }
    return 'LINKED';
  }

  async listPending(userId: string): Promise<PendingPlaceLinksModel> {
    const store = await this.requireStore(userId);
    const rows = await this.links.listPending(store.id, PENDING_LIMIT);
    return {
      items: rows.flatMap((row) => toCard(row, store.name) ?? []),
    };
  }

  async answer(
    userId: string,
    linkId: string,
    action: PlaceLinkAnswer,
  ): Promise<PlaceLinkCardModel> {
    const store = await this.requireStore(userId);
    const link = await this.links.findOwned(linkId, store.id);
    // 남의 줄과 해제된 줄은 없는 줄이다.
    if (!link || link.status === 'REVOKED') {
      throw new AppError('NOT_FOUND', '확인 카드를 찾을 수 없어요.');
    }
    const card = (row: StorePlaceLink) => {
      const model = toCard(row, store.name);
      if (!model)
        throw new AppError('NOT_FOUND', '확인 카드를 찾을 수 없어요.');
      return model;
    };

    if (action === 'confirm') {
      if (link.status === 'LINKED') return card(link);
      if (link.status === 'REJECTED')
        throw new AppError('CONFLICT', ALREADY_ANSWERED);
      return card(
        await this.save(
          link,
          userId,
          'LINKED',
          'CONFIRM_CARD',
          LINKED_ELSEWHERE,
        ),
      );
    }
    if (action === 'reject') {
      if (link.status === 'REJECTED') return card(link);
      if (link.status === 'LINKED')
        throw new AppError('CONFLICT', ALREADY_ANSWERED);
      return card(await this.save(link, userId, 'REJECTED', link.method));
    }
    // unlink: 점수 자동·확인 카드로 붙은 줄만 뗄 수 있다. 지도 링크는 A2에서, 운영자 줄은 운영자가 바꾼다.
    // 이미 뗀 줄에 다시 보내면 같은 답이라 그대로 돌려준다.
    if (link.status === 'REJECTED') return card(link);
    if (
      link.status !== 'LINKED' ||
      (link.method !== 'SCORE_AUTO' && link.method !== 'CONFIRM_CARD')
    ) {
      throw new AppError('CONFLICT', CANNOT_UNLINK);
    }
    return card(await this.save(link, userId, 'REJECTED', link.method));
  }

  // 가게의 줄 하나를 카드로 만든다. 가게 저장 응답(A2)이 대기 카드를 실을 때 쓴다. 해제된 줄과 남의 줄은 null이다.
  async cardOf(
    storeId: string,
    linkId: string,
  ): Promise<PlaceLinkCardModel | null> {
    const found = await this.links.findOwnedWithStoreName(linkId, storeId);
    return found ? toCard(found.link, found.storeName) : null;
  }

  // 탈퇴한 가게의 연결과 대기를 모두 해제한다(P13).
  revokeAllForStore(storeId: string): Promise<void> {
    return this.links.revokeAllForStore(storeId);
  }

  // 탈퇴하는 사용자의 가게를 찾아 연결을 푼다(탈퇴 참여자가 쓴다). 가게가 없으면(크리에이터, 가게를 만들기 전) 할 일이 없다.
  // 이 모듈은 가게 모듈을 import하지 않으므로 같은 모듈의 findMyStore로 가게 id를 찾는다. 탈퇴 정리는 가게 행의
  // deleted_at을 채우지 않아 익명화 뒤에도 찾아지지만, 그래도 가게 정리(stores)보다 앞에서 부른다.
  // 알림·감사 기록은 만들지 않는다(행의 상태만 바꾼다): 탈퇴자에게 새 알림이 생기면 안 된다.
  async revokeAllForDeletedOwner(ownerId: string): Promise<void> {
    const store = await this.links.findMyStore(ownerId);
    if (!store) return;
    await this.links.revokeAllForStore(store.id);
  }

  // 운영자가 잘못 붙은 줄을 해제한다(7.4). 연결됨·대기만 해제하고, 거절·해제된 줄이나 없는 id는 거절한다.
  // tx는 운영 명령이 감사 기록과 같은 트랜잭션으로 묶으려고 넘긴다. 거절은 AppError이고 운영 명령이 운영자 문구로 바꾼다.
  async revokeByOperator(
    linkId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (!(await this.links.findById(linkId, tx))) {
      throw new AppError('NOT_FOUND', LINK_NOT_FOUND);
    }
    if (!(await this.links.revokeActive(linkId, tx))) {
      throw new AppError('CONFLICT', CANNOT_REVOKE);
    }
  }

  // 운영자가 가게에 장소를 직접 연결한다(7.4). 사람이 하는 경로라 거절·해제된 줄도 되살린다(P15).
  // 점수는 없고, 확인한 사람은 비운다: 운영자는 users 표의 사람이 아니라 감사 기록(ops_audit_logs)에 이름이 남는다.
  // 받은 줄의 근거(signals)와 글 주소는 지우지 않고 그대로 둔다.
  async linkByOperator(
    storeId: string,
    source: PlaceLinkSource,
    rawExternalId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    // 글 주소는 matchPost와 같은 키로 맞춘다. 그래야 운영자가 넣은 줄과 자동 판정이 같은 줄을 본다.
    const externalId =
      source === 'POST_URL'
        ? canonicalReviewPostUrl(rawExternalId)
        : rawExternalId;
    if (externalId === null) throw new AppError('CONFLICT', INVALID_POST_URL);
    if (!(await this.links.storeExists(storeId, tx))) {
      throw new AppError('NOT_FOUND', STORE_NOT_FOUND);
    }
    if (await this.links.findLinkedElsewhere(source, externalId, storeId, tx)) {
      throw new AppError('CONFLICT', LINKED_ELSEWHERE);
    }
    const existing = await this.links.findByKey(
      storeId,
      source,
      externalId,
      tx,
    );
    const saved = await this.links.upsert(
      {
        storeId,
        source,
        externalId,
        method: 'OPERATOR',
        status: 'LINKED',
        score: null,
        signals: existing ? rowOf(existing).signals : null,
        evidenceUrl: existing?.evidenceUrl ?? null,
        confirmedBy: null,
        confirmedAt: this.clock.now(),
      },
      tx,
    );
    // 위에서 본 뒤에 다른 가게가 먼저 연결한 경쟁이다.
    if (saved === 'LINKED_ELSEWHERE') {
      throw new AppError('CONFLICT', LINKED_ELSEWHERE);
    }
  }

  // 사람이 답한 줄을 고친다. 점수·근거·글 주소는 그대로 두고 상태와 확인한 사람만 바꾼다(upsert는 받은 값으로 덮어쓰므로 모두 다시 넘긴다).
  private async save(
    link: StorePlaceLink,
    userId: string,
    status: 'LINKED' | 'REJECTED',
    method: StorePlaceLink['method'],
    conflictMessage?: string,
  ): Promise<StorePlaceLink> {
    const saved = await this.links.upsert({
      ...rowOf(link),
      status,
      method,
      confirmedBy: userId,
      confirmedAt: this.clock.now(),
    });
    if (saved === 'LINKED_ELSEWHERE') {
      // 그 사이 다른 가게가 같은 장소를 연결했다. 줄은 대기로 남는다.
      throw new AppError('CONFLICT', conflictMessage ?? LINKED_ELSEWHERE);
    }
    return saved;
  }

  // 같은 이름 핵심의 다른 공개 가게가 있으면 프랜차이즈 상황이다(6.3). 핵심이 비면 접두 없이 아무 가게나 읽히므로 부르지 않는다.
  private async sameNameStoreExists(anchor: PlaceAnchor): Promise<boolean> {
    const { core } = nameCore(anchor.name);
    if (core === '') return false;
    const names = await this.links.existsOtherPublishedSameName(
      anchor.storeId,
      core.slice(0, SAME_NAME_PREFIX),
    );
    return names.some((name) => nameCore(name).core === core);
  }

  private async requireStore(userId: string) {
    if ((await this.users.getRole(userId)) !== 'STORE') {
      throw new AppError('FORBIDDEN', '광고주 계정만 쓸 수 있어요.');
    }
    const store = await this.links.findMyStore(userId);
    if (!store) throw new AppError('NOT_FOUND', '가게를 먼저 만들어 주세요.');
    return store;
  }
}
