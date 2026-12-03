import { config } from 'dotenv';
import { assertDevTarget, readDevProjectRef } from '../seed/lib/dev-target';
import { SeedError } from '../seed/lib/supabase-admin';
import { SupabaseStorageAdapter } from '../src/core/integrations/storage/supabase-storage.adapter';
import { ensureDraftsBucket } from '../src/core/integrations/storage/ensure-drafts-bucket';
import { ensurePortfolioBucket } from '../src/core/integrations/storage/ensure-portfolio-bucket';
import {
  DRAFTS_BUCKET,
  PHOTOS_BUCKET,
  PORTFOLIO_BUCKET,
  PRIVATE_BUCKET,
} from '../src/core/integrations/storage/storage.port';
import {
  MAX_PHOTO_BYTES,
  PHOTO_CONTENT_TYPES,
} from '../src/core/uploads/photo-rules';

// api/.env를 읽는다. 값은 코드에서 출력하지 않는다.
config({ quiet: true });

// 개발용 원격 Supabase 프로젝트에 Storage 버킷을 만든다. 여러 번 돌려도 안전하다.
async function main(): Promise<void> {
  const { NODE_ENV, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  // 키가 비었는지보다 먼저, 개발 환경·개발 프로젝트가 맞는지부터 확인한다.
  assertDevTarget({
    nodeEnv: NODE_ENV,
    supabaseUrl: SUPABASE_URL,
    devProjectRef: readDevProjectRef(),
  });
  if (!SUPABASE_SERVICE_ROLE_KEY) {
    throw new SeedError('api/.env에 SUPABASE_SERVICE_ROLE_KEY 값이 필요해요.');
  }
  const storage = new SupabaseStorageAdapter(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  );
  // 서명된 업로드 주소는 크기를 강제하지 않으므로, 저장소 쪽에서도 크기와 형식을 막는다.
  // 이미 있는 버킷은 설정만 맞추고, 안의 파일은 건드리지 않는다.
  const limits = {
    fileSizeLimit: MAX_PHOTO_BYTES,
    allowedMimeTypes: [...PHOTO_CONTENT_TYPES],
  };
  const photos = await storage.ensureBucket(PHOTOS_BUCKET, {
    public: true,
    ...limits,
  });
  console.log(
    photos === 'created'
      ? `Storage 버킷 "${PHOTOS_BUCKET}"를 공개로 만들었어요.`
      : `Storage 버킷 "${PHOTOS_BUCKET}"는 이미 있어서 설정만 맞췄어요.`,
  );
  // 조회수 캡처는 비공개 버킷에 둔다. 읽는 주소는 서버가 당사자에게만 기한을 두고 서명해 준다.
  const evidence = await storage.ensureBucket(PRIVATE_BUCKET, {
    public: false,
    ...limits,
  });
  console.log(
    evidence === 'created'
      ? `Storage 버킷 "${PRIVATE_BUCKET}"를 비공개로 만들었어요.`
      : `Storage 버킷 "${PRIVATE_BUCKET}"는 이미 있어서 설정만 맞췄어요.`,
  );
  // 대표 게시물 영상은 누구나 볼 수 있어야 해서 공개 버킷이다. 100MB·mp4만 받는다.
  // 프로젝트의 전역 업로드 한도가 100MB보다 작으면 버킷 한도 없이 만들고(서버가 100MB를 검사한다) 경고한다.
  const portfolio = await ensurePortfolioBucket(storage);
  console.log(
    portfolio.result === 'created'
      ? `Storage 버킷 "${PORTFOLIO_BUCKET}"를 공개로 만들었어요.`
      : `Storage 버킷 "${PORTFOLIO_BUCKET}"는 이미 있어서 설정만 맞췄어요.`,
  );
  if (portfolio.limitless) {
    console.warn(
      `경고: 전역 업로드 한도가 100MB보다 작아 "${PORTFOLIO_BUCKET}" 버킷을 한도 없이 만들었어요(mp4만 허용). 서버가 100MB를 검사하고, 프로젝트의 전역 업로드 한도가 그대로 적용돼요. 운영 프로젝트는 전역 한도를 100MB 이상으로 올려야 해요.`,
    );
  }
  // 광고 초안은 영상이 커서 사진·캡처와 한도가 다르다. 비공개이고 읽는 주소는 서버가 당사자에게만 서명해 준다.
  // 프로젝트의 전역 업로드 한도가 300MB보다 작으면 버킷 한도 없이 만들고(서버가 300MB를 검사한다) 경고한다.
  const drafts = await ensureDraftsBucket(storage);
  console.log(
    drafts.result === 'created'
      ? `Storage 버킷 "${DRAFTS_BUCKET}"를 비공개로 만들었어요.`
      : `Storage 버킷 "${DRAFTS_BUCKET}"는 이미 있어서 설정만 맞췄어요.`,
  );
  if (drafts.limitless) {
    console.warn(
      `경고: 전역 업로드 한도가 300MB보다 작아 "${DRAFTS_BUCKET}" 버킷을 한도 없이 만들었어요. 서버가 300MB를 검사해요. 운영 프로젝트는 전역 한도를 300MB 이상으로 올려야 해요.`,
    );
  }
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    // 사용자에게 보여줘도 되는 메시지만 출력한다. 그 밖의 오류는 종류만 알리고 자세한 값은 숨긴다.
    if (error instanceof SeedError) {
      console.error(error.message);
    } else {
      const name = error instanceof Error ? error.name : 'UnknownError';
      console.error(`Storage 설정이 실패했어요. (${name})`);
    }
    process.exit(1);
  },
);
