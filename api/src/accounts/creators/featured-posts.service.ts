import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppError } from '../../core/common/errors/app-error';
import { Clock } from '../../core/common/clock';
import {
  PHOTOS_BUCKET,
  PORTFOLIO_BUCKET,
  StoragePort,
} from '../../core/integrations/storage/storage.port';
import { UploadsService } from '../../core/uploads/uploads.service';
import {
  FEATURED_VIDEO_CONTENT_TYPES,
  MAX_FEATURED_VIDEO_BYTES,
} from '../../core/uploads/video-rules';
import { UsersService } from '../users/users.service';
import {
  FeaturedPostModel,
  MyFeaturedPostModel,
} from './dto/featured-post.model';
import type { ReplaceFeaturedPostsDto } from './dto/replace-featured-posts.dto';
import {
  FeaturedPostDraft,
  MAX_FEATURED_POSTS,
  firstLine,
  validateReplacement,
} from './featured-post-rules';
import {
  FeaturedPostPlanItem,
  FeaturedPostRow,
  FeaturedPostsRepository,
} from './featured-posts.repository';

const HELD_MESSAGE = '확인 중인 콘텐츠는 다시 올릴 수 없어요.';

function blankToNull(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

// 저장소가 돌려주는 형식에는 `; charset=…` 같은 꼬리가 붙을 수 있어 앞부분만 본다.
function baseType(contentType: string): string {
  return contentType.split(';')[0].trim().toLowerCase();
}

// 운영자가 지운 게시물의 파일: 사진·첫 화면 그림(photos)과 영상(portfolio).
export interface OperatorDeletedFiles {
  photos: string[];
  videos: string[];
}

@Injectable()
export class FeaturedPostsService {
  private readonly logger = new Logger(FeaturedPostsService.name);

  // 다른 모듈(인스타 가져오기 입력 한도)이 creators 내부 규칙 파일을 import하지 않고 한도를 읽도록 내보낸다.
  static readonly MAX_POSTS = MAX_FEATURED_POSTS;

  constructor(
    private readonly posts: FeaturedPostsRepository,
    private readonly users: UsersService,
    private readonly uploads: UploadsService,
    private readonly storage: StoragePort,
    private readonly clock: Clock,
  ) {}

  // 인스타그램 글에서 카드에 쓸 한 줄(첫 줄, 40자까지)을 뽑는다. 인스타 모듈이 creators의 내부 규칙 파일을 직접 import하지 않도록 서비스로 내보낸다.
  captionFromInstagram(text: string | null): string | null {
    return firstLine(text);
  }

  // 블로그 글 제목에서 카드에 쓸 한 줄을 뽑는다(인스타와 같은 규칙: 첫 줄, 40자까지).
  captionFromBlogTitle(title: string): string | null {
    return firstLine(title);
  }

  // 본인에게는 살아 있는 행 전부. 한도 3으로 줄기 전에 네 개를 저장한 사람의 4번째는 hidden으로 내려 앱이 "남에게 안 보임"을 알린다.
  async listMine(userId: string): Promise<MyFeaturedPostModel[]> {
    await this.assertCreator(userId);
    return (await this.posts.listLive(userId)).map((row) =>
      this.toMyModel(row),
    );
  }

  // 목록 전체를 한 번에 바꾼다(부분 저장 없음). 목록의 차례가 곧 순서이고 항상 1..n이다.
  // `{id}`만 온 항목은 있던 행을 그대로 두고, 빠진 기존 행은 지운다.
  async replaceMine(
    userId: string,
    items: ReplaceFeaturedPostsDto['items'],
  ): Promise<MyFeaturedPostModel[]> {
    await this.assertCreator(userId);
    const liveRows = await this.posts.listLive(userId);
    const live = new Map(liveRows.map((row) => [row.id, row]));
    const drafts: FeaturedPostDraft[] = [];
    const plan: FeaturedPostPlanItem[] = [];
    const keptIds = new Set<string>();
    for (const item of items) {
      if (item.id) {
        // 남의 게시물 ID는 없는 ID와 같게 보이도록 404로 답한다.
        const row = live.get(item.id);
        if (!row) {
          throw new AppError('NOT_FOUND', '대표 게시물을 찾을 수 없어요.');
        }
        if (keptIds.has(row.id)) {
          throw new AppError(
            'VALIDATION_FAILED',
            '같은 게시물을 두 번 넣을 수 없어요.',
          );
        }
        keptIds.add(row.id);
        drafts.push(toDraft(row));
        plan.push({ keepId: row.id });
        continue;
      }
      const thumbnailPath = blankToNull(item.thumbnailPath);
      // 영상 게시물의 사진 칸은 첫 화면 그림 하나라서 앱이 mediaPath를 따로 보내지 않아도 된다.
      const mediaPath =
        blankToNull(item.mediaPath) ??
        (item.kind === 'VIDEO' ? thumbnailPath : null);
      if (!item.source || !item.kind || !mediaPath) {
        throw new AppError(
          'VALIDATION_FAILED',
          '새 게시물은 출처, 종류, 파일 경로가 필요해요.',
        );
      }
      const draft: FeaturedPostDraft = {
        source: item.source,
        kind: item.kind,
        mediaPath,
        thumbnailPath,
        caption: blankToNull(item.caption),
        instagramMediaId: blankToNull(item.instagramMediaId),
        sourceUrl: blankToNull(item.sourceUrl),
        videoPath: blankToNull(item.videoPath),
        durationSec: item.durationSec ?? null,
      };
      this.assertOwnedFiles(userId, draft);
      drafts.push(draft);
      plan.push({ draft });
    }
    // 블로그 게시물은 본인 확인된 블로그의 글만 새로 받는다. 이미 저장된 블로그 게시물은 확인이 풀려도 남는다.
    const savedBlogPosts = new Map(
      liveRows
        .filter((row) => row.source === 'NAVER_BLOG')
        .map((row) => [row.mediaPath, row.sourceUrl]),
    );
    const verifiedBlogId = drafts.some((d) => d.source === 'NAVER_BLOG')
      ? await this.posts.findVerifiedBlogId(userId)
      : null;
    validateReplacement(drafts, verifiedBlogId, savedBlogPosts);
    await this.assertUploaded(plan);

    const saved = await this.posts.replace(userId, plan, this.clock.now());
    // 확인한 뒤 잠금 안에서 그 행이 없어졌다면 다른 기기가 먼저 바꾼 것이다.
    if (saved === 'MISSING') {
      throw new AppError('NOT_FOUND', '대표 게시물을 찾을 수 없어요.');
    }
    // 신고로 숨겨진 게시물과 같은 파일을 새 게시물로 다시 올려 숨김을 피하는 길을 막는다(저장소가 잠금 안에서 본다).
    if (saved === 'HELD') {
      throw new AppError('CONFLICT', HELD_MESSAGE);
    }
    await this.removeDroppedVideos(liveRows, saved);
    return saved.map((row) => this.toMyModel(row));
  }

  // 인스타그램에서 이미 대표 게시물로 가져온 원본 게시물 ID들(인스타 가져오기가 "가져옴"을 판단한다).
  async listInstagramMediaIds(userId: string): Promise<Set<string>> {
    const ids = (await this.posts.listLive(userId)).flatMap((row) =>
      row.instagramMediaId ? [row.instagramMediaId] : [],
    );
    return new Set(ids);
  }

  // 신고로 숨겨진 채 남은(지운 행 포함) 게시물의 인스타그램 게시물 ID들. 인스타 가져오기가 복사 전에 다시 올리기를 거절하는 데 쓴다.
  async listHeldInstagramMediaIds(userId: string): Promise<Set<string>> {
    return new Set(await this.posts.listHeldInstagramMediaIds(userId));
  }

  // 카드 목록이 줄마다 읽지 않도록 여러 크리에이터의 대표 게시물을 한 번에 읽는다. 없는 사람은 빈 목록이다.
  async listForCreators(
    userIds: string[],
  ): Promise<Map<string, FeaturedPostModel[]>> {
    const result = new Map<string, FeaturedPostModel[]>(
      userIds.map((id) => [id, []]),
    );
    for (const row of await this.posts.listLiveForCreators(userIds)) {
      result.get(row.creatorId)?.push(this.toModel(row));
    }
    return result;
  }

  // 1번 게시물이 카드 첫 장이다. 하트·대화 카드가 사본으로 남기는 한 줄과 사진 경로. 게시물이 없으면 null.
  // 하트 사본은 상대에게 보이는 값이라 숨겨진(신고) 게시물은 건너뛰고 그다음 게시물을 첫 장으로 쓴다(카드와 같은 기준).
  async getFirstPostCopy(
    userId: string,
  ): Promise<{ headline: string | null; photoPath: string } | null> {
    // 남에게 보이는 한도 안(1~3번) 자리만 쓴다: 한도 밖 옛 행이 첫 장이 되면 카드·프로필에 없는 사진이 사본으로 나간다.
    const first = (await this.posts.listLive(userId)).find(
      (row) => !row.hiddenAt && row.position <= MAX_FEATURED_POSTS,
    );
    return first
      ? {
          headline: first.caption,
          photoPath: first.thumbnailPath ?? first.mediaPath,
        }
      : null;
  }

  // 광고주가 신고할 수 있는 게시물(살아 있고 숨겨지지 않았고 남에게 보이는 자리). 올린 사람이 누구인지만 돌려준다.
  // 가시성(차단·피하는 업종)은 부르는 쪽이 이 크리에이터 id로 따로 거른다.
  findReportable(
    postId: string,
  ): Promise<{ id: string; creatorId: string } | null> {
    return this.posts.findReportable(postId);
  }

  // 신고 트랜잭션 안에서 게시물 행을 잠근다(같은 게시물의 신고가 한 줄로 선다). 그 사이 지워졌으면 null.
  lockForReport(
    postId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ id: string; creatorId: string } | null> {
    return this.posts.lockLive(postId, tx);
  }

  // 열린 신고가 한도에 닿았을 때 숨긴다. 이미 숨겨졌거나 지워졌으면 false라, 같은 신고 묶음의 두 번째는 숨김 알림을 보내지 않는다.
  hideForReports(
    postId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<boolean> {
    return this.posts.hideIfVisible(postId, now, tx);
  }

  // 운영 명령 resolve-content-reports가 대상이 있는지만 본다(지워진 게시물도 열린 신고는 닫을 수 있다).
  async findForOperator(
    postId: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ creatorId: string; hidden: boolean; deleted: boolean } | null> {
    const row = await this.posts.findAny(postId, tx);
    return row
      ? {
          creatorId: row.creatorId,
          hidden: row.hiddenAt !== null,
          deleted: row.deletedAt !== null,
        }
      : null;
  }

  // 운영 명령 unhide-content: 숨김을 푼다. 지운 게시물도 푼다(본인이 지운 뒤 같은 파일을 다시 올릴 수 있게).
  async unhideByOperator(
    postId: string,
    tx: Prisma.TransactionClient,
  ): Promise<
    | { result: 'MISSING' }
    | { result: 'NOT_HIDDEN' }
    | { result: 'UNHIDDEN'; creatorId: string }
  > {
    const row = await this.posts.findAny(postId, tx);
    if (!row) return { result: 'MISSING' };
    if (!(await this.posts.unhide(postId, tx))) return { result: 'NOT_HIDDEN' };
    return { result: 'UNHIDDEN', creatorId: row.creatorId };
  }

  // 운영 명령 delete-content: 지우고 남은 게시물의 순서를 1..n으로 당긴다. 지울 파일 목록을 돌려주고,
  // 파일은 트랜잭션이 커밋된 뒤에 removeFiles로 지운다(롤백되면 파일이 먼저 사라지지 않게). 이미 지워졌으면 ALREADY.
  async deleteByOperator(
    postId: string,
    now: Date,
    tx: Prisma.TransactionClient,
  ): Promise<
    | { result: 'MISSING' }
    | { result: 'ALREADY' }
    | { result: 'DELETED'; creatorId: string; files: OperatorDeletedFiles }
  > {
    const row = await this.posts.findAny(postId, tx);
    if (!row) return { result: 'MISSING' };
    const done = await this.posts.softDelete(postId, now, tx);
    if (!done) return { result: 'ALREADY' };
    // 남은 게시물이 같은 파일을 쓰고 있으면 지우지 않는다.
    const used = new Set(
      done.remaining.flatMap((r) => [
        r.mediaPath,
        r.thumbnailPath,
        r.videoPath,
      ]),
    );
    const photos = [row.mediaPath, row.thumbnailPath].filter(
      (path): path is string => !!path && !used.has(path),
    );
    const videos = [row.videoPath].filter(
      (path): path is string => !!path && !used.has(path),
    );
    return {
      result: 'DELETED',
      creatorId: row.creatorId,
      files: { photos: [...new Set(photos)], videos },
    };
  }

  // 지운 게시물의 파일을 지운다. 커밋 뒤의 일이라 실패해도 던지지 않고 false를 돌려준다(경고 로그에는 게시물 id만 남긴다).
  async removeFiles(
    postId: string,
    files: OperatorDeletedFiles,
  ): Promise<boolean> {
    // 사진 지우기가 실패해도 공개 버킷의 영상은 지워야 하므로(삭제의 핵심) 둘을 따로 시도한다.
    const results = await Promise.allSettled([
      this.storage.remove(PHOTOS_BUCKET, files.photos),
      this.storage.remove(PORTFOLIO_BUCKET, files.videos),
    ]);
    if (results.every((result) => result.status === 'fulfilled')) return true;
    this.logger.warn(
      `지운 대표 게시물의 파일을 지우지 못했어요. (게시물 ${postId})`,
    );
    return false;
  }

  // 목록에서 빠진 게시물의 영상 파일은 커밋 뒤에 지운다(저장이 롤백되면 파일이 먼저 사라지지 않게).
  // 지우지 못해도 저장은 성공이다: 파일만 남을 뿐이라 경고 로그에 게시물 id만 남긴다(경로·사용자 정보는 남기지 않는다).
  // 빠진 행의 파일을 새 게시물이 다시 쓰고 있으면 지우지 않는다.
  private async removeDroppedVideos(
    before: FeaturedPostRow[],
    after: FeaturedPostRow[],
  ): Promise<void> {
    const stillUsed = new Set(after.flatMap((row) => row.videoPath ?? []));
    const keptIds = new Set(after.map((row) => row.id));
    const dropped = before.filter(
      (row) =>
        !keptIds.has(row.id) && row.videoPath && !stillUsed.has(row.videoPath),
    );
    if (dropped.length === 0) return;
    try {
      await this.storage.remove(
        PORTFOLIO_BUCKET,
        dropped.flatMap((row) => row.videoPath ?? []),
      );
    } catch {
      this.logger.warn(
        `빠진 대표 게시물의 영상 파일을 지우지 못했어요. (게시물 ${dropped.map((row) => row.id).join(', ')})`,
      );
    }
  }

  private async assertCreator(userId: string): Promise<void> {
    if ((await this.users.getRole(userId)) !== 'CREATOR') {
      throw new AppError('FORBIDDEN', '크리에이터 계정만 쓸 수 있어요.');
    }
  }

  // 남의 경로나 임의 경로를 끼워 넣지 못하게 한다. 업로드 규칙은 FORBIDDEN을 던지지만 이 요청에서는 잘못된 입력이라 400으로 돌려준다.
  private assertOwnedFiles(userId: string, draft: FeaturedPostDraft): void {
    const wrong = new AppError('VALIDATION_FAILED', '내 사진이 아니에요.');
    const photo = (path: string): void => {
      try {
        this.uploads.assertOwnedPath(userId, path, 'FEATURED_POST');
      } catch {
        throw wrong;
      }
    };
    // 영상 게시물도 사진 칸(mediaPath, thumbnailPath)은 첫 화면 그림이라 모두 내 폴더의 사진 경로다.
    photo(draft.mediaPath);
    if (draft.thumbnailPath) photo(draft.thumbnailPath);
    // 영상 파일은 내 폴더가 아니면 403이다(남의 영상을 끼워 넣는 시도).
    if (draft.videoPath)
      this.uploads.assertOwnedVideoPath(userId, draft.videoPath);
  }

  // 올리지 않은 경로를 막는다(주소만 받고 PUT을 하지 않은 경우). 새 게시물의 파일만 본다.
  private async assertUploaded(plan: FeaturedPostPlanItem[]): Promise<void> {
    // 영상 게시물은 파일 경로와 첫 화면 경로가 같으므로 한 번만 확인한다.
    const paths = new Set(
      plan.flatMap((item) =>
        'draft' in item
          ? [item.draft.mediaPath, item.draft.thumbnailPath ?? []].flat()
          : [],
      ),
    );
    const found = await Promise.all(
      [...paths].map((path) => this.storage.exists(path, PHOTOS_BUCKET)),
    );
    if (found.some((exists) => !exists)) {
      throw new AppError('VALIDATION_FAILED', '올리지 않은 사진이에요.');
    }
    const videoPaths = plan.flatMap((item) =>
      'draft' in item && item.draft.videoPath ? [item.draft.videoPath] : [],
    );
    for (const path of videoPaths) await this.assertVideoStored(path);
  }

  // 클라이언트가 말한 크기가 아니라 저장소의 실제 값으로 본다: 파일이 있고, 100MB 이하이고, video/mp4여야 한다.
  private async assertVideoStored(path: string): Promise<void> {
    const stat = await this.storage.stat(PORTFOLIO_BUCKET, path);
    if (!stat || stat.sizeBytes < 1) {
      throw new AppError('VALIDATION_FAILED', '파일을 찾을 수 없어요.');
    }
    if (stat.sizeBytes > MAX_FEATURED_VIDEO_BYTES) {
      throw new AppError(
        'VALIDATION_FAILED',
        '영상이 너무 커요. 100MB 이하로 골라 주세요.',
      );
    }
    if (
      !(FEATURED_VIDEO_CONTENT_TYPES as readonly string[]).includes(
        baseType(stat.contentType),
      )
    ) {
      throw new AppError('VALIDATION_FAILED', '올릴 수 없는 파일 형식이에요.');
    }
  }

  private toModel(row: FeaturedPostRow): FeaturedPostModel {
    return {
      id: row.id,
      position: row.position,
      source: row.source,
      kind: row.kind,
      photoUrl: this.storage.publicUrl(row.thumbnailPath ?? row.mediaPath),
      mediaUrl: this.storage.publicUrl(row.mediaPath),
      videoUrl: row.videoPath
        ? this.storage.publicUrl(row.videoPath, PORTFOLIO_BUCKET)
        : null,
      durationSec: row.durationSec,
      caption: row.caption,
      instagramMediaId: row.instagramMediaId,
      // 남에게 가는 읽기에는 한도를 넘는 행이 아예 나오지 않으니 거기서는 늘 false다.
      hidden: row.position > MAX_FEATURED_POSTS,
      // 신고로 숨겨진 게시물은 남에게 가는 읽기에서 빠지므로 거기서는 늘 false다. 본인 목록만 true가 될 수 있다.
      underReview: row.hiddenAt !== null,
    };
  }

  // 본인 목록에만 글 주소를 담는다. 남에게 가는 카드·프로필(toModel)에는 이 칸이 아예 없다(설계 Ruling 24).
  private toMyModel(row: FeaturedPostRow): MyFeaturedPostModel {
    return { ...this.toModel(row), sourceUrl: row.sourceUrl };
  }
}

function toDraft(row: FeaturedPostRow): FeaturedPostDraft {
  return {
    source: row.source,
    kind: row.kind,
    mediaPath: row.mediaPath,
    thumbnailPath: row.thumbnailPath,
    caption: row.caption,
    instagramMediaId: row.instagramMediaId,
    sourceUrl: row.sourceUrl,
    videoPath: row.videoPath,
    durationSec: row.durationSec,
  };
}
