import { prisma } from './setup-db';

const BRAND = '99999999-9999-4999-8999-999999999a01';
const CREATOR = '99999999-9999-4999-8999-999999999a02';

// 제작·검토·회고 계획의 표(production_guides, draft_*, retrospectives, keep_entries)와 비공개 버킷 drafts.
// RLS는 rls.db-spec이 모든 표에서 확인한다.
describe('production, review and retro schema', () => {
  async function createCollaboration(creatorId = CREATOR) {
    return prisma.collaboration.create({
      data: {
        kind: 'BRAND_CONTRACT',
        stage: 'GUIDED',
        commissionerId: BRAND,
        creatorId,
        terms: {},
        settlementMethod: 'FIXED',
        // 옛 브랜드 협업은 소프트 삭제된 채로만 남는다(제작 표는 휴면).
        deletedAt: new Date(),
      },
    });
  }

  async function createVersion(
    collaborationId: string,
    version: number,
    status: 'UPLOADING' | 'SUBMITTED' | 'ABANDONED',
  ) {
    return prisma.draftVersion.create({
      data: { collaborationId, version, status },
    });
  }

  beforeEach(async () => {
    await prisma.user.createMany({
      data: [{ id: BRAND }, { id: CREATOR, role: 'CREATOR' }],
    });
  });

  it('keeps one live version number per collaboration but allows reuse after abandon', async () => {
    const { id } = await createCollaboration();
    await createVersion(id, 1, 'SUBMITTED');
    await expect(createVersion(id, 1, 'UPLOADING')).rejects.toThrow();

    // 올리다 그만둔 판본은 번호를 비워 준다. 그 번호를 다시 쓸 수 있고, 그만둔 행이 여럿이어도 된다.
    await createVersion(id, 2, 'ABANDONED');
    await createVersion(id, 2, 'ABANDONED');
    await createVersion(id, 2, 'SUBMITTED');
    await expect(createVersion(id, 2, 'SUBMITTED')).rejects.toThrow();
    expect(await prisma.draftVersion.count()).toBe(4);
  });

  it('allows only one uploading version per collaboration', async () => {
    const first = await createCollaboration();
    await createVersion(first.id, 1, 'UPLOADING');
    await expect(createVersion(first.id, 2, 'UPLOADING')).rejects.toThrow();
    // 제출이 끝난 판본이 있어도, 다른 협업이어도 올리는 중인 판본은 하나씩 있을 수 있다.
    await createVersion(first.id, 2, 'SUBMITTED');
    const other = await prisma.collaboration.create({
      data: {
        kind: 'BRAND_CONTRACT',
        stage: 'GUIDED',
        commissionerId: BRAND,
        creatorId: CREATOR,
        terms: {},
        settlementMethod: 'FIXED',
        deletedAt: new Date(),
      },
    });
    await expect(createVersion(other.id, 1, 'UPLOADING')).resolves.toBeTruthy();
  });

  it('rejects the same file code twice in one collaboration but allows it in another', async () => {
    const first = await createCollaboration();
    const second = await createCollaboration();
    const v1 = await createVersion(first.id, 1, 'SUBMITTED');
    const v2 = await createVersion(first.id, 2, 'SUBMITTED');
    const other = await createVersion(second.id, 1, 'SUBMITTED');
    const piece = (
      draftVersionId: string,
      collaborationId: string,
      pieceIndex: number,
      fileCode: string,
    ) =>
      prisma.draftPiece.create({
        data: {
          draftVersionId,
          collaborationId,
          pieceIndex,
          kind: 'VIDEO',
          durationSec: 30,
          fileCode,
        },
      });

    await piece(v1.id, first.id, 1, 'A12');
    await expect(piece(v2.id, first.id, 1, 'A12')).rejects.toThrow();
    await expect(piece(other.id, second.id, 1, 'A12')).resolves.toBeTruthy();
  });

  it('rejects file codes outside the letter and two digits format', async () => {
    const { id } = await createCollaboration();
    const v1 = await createVersion(id, 1, 'SUBMITTED');
    const piece = (pieceIndex: number, fileCode: string) =>
      prisma.draftPiece.create({
        data: {
          draftVersionId: v1.id,
          collaborationId: id,
          pieceIndex,
          kind: 'VIDEO',
          fileCode,
        },
      });
    // 헷갈리는 글자 I, O와 소문자, 자릿수가 다른 값은 DB가 막는다.
    await expect(piece(1, 'I12')).rejects.toThrow();
    await expect(piece(1, 'O12')).rejects.toThrow();
    await expect(piece(1, 'a12')).rejects.toThrow();
    await expect(piece(1, 'A1')).rejects.toThrow();
    await expect(piece(1, 'A123')).rejects.toThrow();
    await expect(piece(1, 'Z99')).resolves.toBeTruthy();
  });

  it('allows many pieces without a file code before submission', async () => {
    const { id } = await createCollaboration();
    const v1 = await createVersion(id, 1, 'UPLOADING');
    await prisma.draftPiece.createMany({
      data: [1, 2, 3].map((pieceIndex) => ({
        draftVersionId: v1.id,
        collaborationId: id,
        pieceIndex,
        kind: 'IMAGES' as const,
      })),
    });
    expect(await prisma.draftPiece.count({ where: { fileCode: null } })).toBe(
      3,
    );
    // 같은 판본 안에서 편 번호는 겹칠 수 없고 1~3만 된다.
    await expect(
      prisma.draftPiece.create({
        data: {
          draftVersionId: v1.id,
          collaborationId: id,
          pieceIndex: 1,
          kind: 'BLOG',
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.draftPiece.create({
        data: {
          draftVersionId: v1.id,
          collaborationId: id,
          pieceIndex: 4,
          kind: 'BLOG',
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects a second retrospective by the same author on one collaboration', async () => {
    const { id } = await createCollaboration();
    const retro = (authorId: string) =>
      prisma.retrospective.create({
        data: {
          collaborationId: id,
          authorId,
          goodPoints: ['FREEDOM', 'QUALITY'],
          wantAgain: true,
        },
      });
    await retro(CREATOR);
    await expect(retro(CREATOR)).rejects.toThrow();
    await expect(retro(BRAND)).resolves.toBeTruthy();
  });

  it('rejects a second keep entry for the same owner and collaboration', async () => {
    const { id } = await createCollaboration();
    const entry = (ownerId: string, counterpartId: string) =>
      prisma.keepEntry.create({
        data: {
          ownerId,
          counterpartId,
          collaborationId: id,
          kind: 'COMPLETED',
          endedAt: new Date('2026-11-20T00:00:00Z'),
        },
      });
    await entry(CREATOR, BRAND);
    await expect(entry(CREATOR, BRAND)).rejects.toThrow();
    await expect(entry(BRAND, CREATOR)).resolves.toBeTruthy();
  });

  it('creates the drafts bucket as private', async () => {
    // 원격 개발 Supabase 프로젝트의 storage.buckets를 읽는다. 버킷은 yarn setup:supabase가 만든다.
    const rows = await prisma.$queryRaw<
      {
        public: boolean;
        file_size_limit: bigint | null;
        allowed_mime_types: string[] | null;
      }[]
    >`
      SELECT public, file_size_limit, allowed_mime_types
      FROM storage.buckets WHERE name = 'drafts'`;
    expect(rows).toHaveLength(1);
    expect(rows[0].public).toBe(false);
    // 전역 업로드 한도가 300MB보다 작은 프로젝트(무료 개발 프로젝트)에서는 setup:supabase가 버킷 한도 없이 만든다(P6).
    // 그때 300MB는 서버가 검사한다. 한도가 있다면 정확히 300MB여야 한다.
    if (rows[0].file_size_limit !== null) {
      expect(Number(rows[0].file_size_limit)).toBe(314572800);
    }
    expect([...(rows[0].allowed_mime_types ?? [])].sort()).toEqual(
      [
        'image/heic',
        'image/jpeg',
        'image/png',
        'video/mp4',
        'video/quicktime',
      ].sort(),
    );
  });
});
