import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SupabaseStorageAdapter } from '../../src/integrations/storage/supabase-storage.adapter';

// 개발용 원격 Supabase의 실제 Storage(drafts 버킷)로 어댑터를 확인한다. 로컬 Supabase는 쓰지 않는다.
// 이 시험이 만든 객체는 시험 안에서 지운다. 키는 api/.env에서 오고(with-test-db가 불러옴) 값을 출력하지 않는다.
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요해요.');
}

const adapter = new SupabaseStorageAdapter(url, key);
// 시험용 객체를 올리는 것만 직접 한다(포트에는 drafts 서버 업로드가 없다). 어댑터 밖의 supabase-js 사용은 이 시험뿐이다.
const direct = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
}).storage.from('drafts');

const prefix = `storage-db-spec/${randomUUID()}`;
const created: string[] = [];

async function plant(name: string): Promise<string> {
  const path = `${prefix}/${name}`;
  const { error } = await direct.upload(path, Buffer.from('cora-draft-test'), {
    contentType: 'video/mp4',
    upsert: true,
  });
  if (error) throw new Error(`시험 파일을 올리지 못했어요: ${error.message}`);
  created.push(path);
  return path;
}

afterAll(async () => {
  if (created.length > 0) await direct.remove(created);
});

describe('SupabaseStorageAdapter against the dev Supabase drafts bucket', () => {
  it('issues a resumable token and a one hour read url from the dev supabase', async () => {
    const path = await plant('read.mp4');

    const upload = await adapter.createResumableUpload(
      'drafts',
      `${prefix}/resumable.mp4`,
      'video/mp4',
    );
    expect(upload.endpoint).toBe(
      `${url}/storage/v1/upload/resumable/sign/drafts/${prefix}/resumable.mp4`,
    );
    expect(upload.token.length).toBeGreaterThan(20);
    // 서명 업로드 토큰은 2시간짜리다(앞뒤 1분은 시계 차이로 본다).
    const remainingMs = upload.expiresAt.getTime() - Date.now();
    expect(remainingMs).toBeGreaterThan(2 * 60 * 60 * 1000 - 60_000);
    expect(remainingMs).toBeLessThanOrEqual(2 * 60 * 60 * 1000 + 60_000);

    const readUrl = await adapter.signedReadUrl('drafts', path, 3600);
    expect(readUrl).toContain('/storage/v1/object/sign/drafts/');
    const response = await fetch(readUrl);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('cora-draft-test');
    // 토큰의 exp가 지금 + 1시간이다.
    const token = new URL(readUrl).searchParams.get('token') ?? '';
    const { exp } = JSON.parse(
      Buffer.from(token.split('.')[1], 'base64url').toString(),
    ) as { exp: number };
    expect(exp - Math.floor(Date.now() / 1000)).toBeGreaterThan(3600 - 60);
    expect(exp - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(3600);
  });

  it('stops serving a read url once its ttl has passed', async () => {
    const path = await plant('short.mp4');
    const readUrl = await adapter.signedReadUrl('drafts', path, 1);
    // 고정으로 오래 기다리지 않고 거절될 때까지 짧게 다시 본다(만료 직후 원격 시계 차이를 견디도록 최대 10초).
    const deadline = Date.now() + 10_000;
    let status = 200;
    while (status < 400 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      status = (await fetch(readUrl)).status;
    }
    expect(status).toBeGreaterThanOrEqual(400);
  });

  it('returns the real size and content type from stat', async () => {
    const path = await plant('stat.mp4');
    await expect(adapter.stat('drafts', path)).resolves.toEqual({
      sizeBytes: Buffer.byteLength('cora-draft-test'),
      contentType: 'video/mp4',
    });
  });

  it('returns null stat for a path that was never uploaded', async () => {
    await expect(
      adapter.stat('drafts', `${prefix}/never-uploaded.mp4`),
    ).resolves.toBeNull();
  });

  it('removes files and ignores paths that do not exist', async () => {
    const path = await plant('remove.mp4');
    await adapter.remove('drafts', [path, `${prefix}/ghost.mp4`]);
    await expect(adapter.stat('drafts', path)).resolves.toBeNull();
    // 이미 없는 것을 다시 지워도 오류가 아니다. 빈 목록도 그렇다.
    await expect(adapter.remove('drafts', [path])).resolves.toBeUndefined();
    await expect(adapter.remove('drafts', [])).resolves.toBeUndefined();
  });
});
