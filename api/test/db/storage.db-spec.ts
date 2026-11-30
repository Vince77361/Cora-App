import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { SupabaseStorageAdapter } from '../../src/core/integrations/storage/supabase-storage.adapter';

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

  // 제출(complete) 뒤에도 업로드 토큰은 발급 시각부터 2시간 유효하다. 같은 토큰으로 이미 올라간 객체를 덮어쓸 수 있다면
  // 승인 기록의 파일 번호가 내용을 고정하지 못하므로, 실제 Storage가 거절하는지 확인한다(2026-11-25 실측).
  it('does not let a used upload token overwrite an object that already exists', async () => {
    const path = `${prefix}/overwrite.mp4`;
    created.push(path);
    const first = Buffer.alloc(1024 * 1024, 0x41);
    const second = Buffer.alloc(1024 * 1024, 0x42);
    const upload = await adapter.createResumableUpload(
      'drafts',
      path,
      'video/mp4',
    );
    const b64 = (value: string) => Buffer.from(value).toString('base64');
    const tus = async (data: Buffer) => {
      const metadata = [
        ['bucketName', 'drafts'],
        ['objectName', path],
        ['contentType', 'video/mp4'],
        ['cacheControl', '3600'],
      ]
        .map(([k, v]) => `${k} ${b64(v)}`)
        .join(',');
      const created = await fetch(upload.endpoint, {
        method: 'POST',
        headers: {
          'Tus-Resumable': '1.0.0',
          'x-signature': upload.token,
          'Upload-Length': String(data.length),
          'Upload-Metadata': metadata,
        },
      });
      const location = created.headers.get('location');
      if (created.status !== 201 || !location) return { patch: null };
      const patched = await fetch(location, {
        method: 'PATCH',
        headers: {
          'Tus-Resumable': '1.0.0',
          'x-signature': upload.token,
          'Content-Type': 'application/offset+octet-stream',
          'Upload-Offset': '0',
        },
        body: new Uint8Array(data),
      });
      return { patch: patched.status };
    };
    const bytesAtPath = async () => {
      const response = await fetch(
        await adapter.signedReadUrl('drafts', path, 120),
      );
      return Buffer.from(await response.arrayBuffer());
    };

    // 처음 올리기는 된다.
    expect((await tus(first)).patch).toBe(204);
    expect((await bytesAtPath()).equals(first)).toBe(true);

    // 같은 토큰으로 TUS를 다시 만들어도, 서명 업로드 PUT(upsert 헤더를 켜도)도 내용이 바뀌지 않는다.
    expect((await tus(second)).patch).not.toBe(204);
    const putUrl = `${url}/storage/v1/object/upload/sign/drafts/${path}?token=${upload.token}`;
    const putHeaders: Record<string, string>[] = [
      { 'Content-Type': 'video/mp4' },
      { 'Content-Type': 'video/mp4', 'x-upsert': 'true' },
    ];
    for (const headers of putHeaders) {
      const put = await fetch(putUrl, {
        method: 'PUT',
        headers,
        body: new Uint8Array(second),
      });
      expect(put.status).toBeGreaterThanOrEqual(400);
    }
    expect((await bytesAtPath()).equals(first)).toBe(true);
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
