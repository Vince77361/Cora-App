import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// 협업을 끝 단계(SETTLED, REFUNDED, CANCELLED, DROPPED)로 옮기는 곳은 모두 CollaborationEndingsService.onEnded를 불러야
// 양쪽 보관함 줄이 생긴다. 새로 끝내는 길을 더하고 onEnded를 빼먹으면 이 시험이 파일 이름을 짚어 실패한다.
// 파일 단위로 보는 거친 안전망이다: advance 계열 호출 바로 뒤(8줄 안)에 끝 단계 글자가 있으면 끝내는 곳으로 본다.
//
// 브랜드 계약의 초안 파일 정리 작업 등록(scheduleDraftCleanupAfterEnd)은 onEnded와 달리 트랜잭션 밖(커밋 뒤)에서 부른다.
// onEnded를 부르는 파일은 아래 두 표 가운데 한 곳에 이유와 함께 적혀 있어야 하고(새 종료 길을 더하면 이 시험이 파일 이름을 짚는다),
// 등록하는 쪽 파일에는 실제로 그 호출이 있어야 한다.
const SRC = join(__dirname, '..');

// onEnded를 부르는 파일 → 커밋 뒤에 정리 작업을 올리는 파일.
const CLEANUP_AFTER_COMMIT: Record<string, string> = {
  // 정산(작업, 운영 명령)과 조회 자료 확인(사장님·자동·운영)은 모두 커밋 뒤 단계 SettlementFinishService.finishBrand를 지난다.
  'settlements/settlements.service.ts':
    'settlements/settlement-finish.service.ts',
  'settlements/view-report.service.ts':
    'settlements/settlement-finish.service.ts',
  // 운영 명령의 강제 환급(멈춘 브랜드 계약이 REFUNDED로 끝나는 유일한 길)은 커밋 뒤에 직접 올린다.
  'ops/ops.service.ts': 'ops/ops.service.ts',
};

// onEnded를 부르지만 살아 있는 초안이 있을 수 없는 길: 초안은 계약 체결(CONTRACTED) 뒤에만 생기고 아래는 그 전이거나 가게 협업이다.
const NO_DRAFT_POSSIBLE: Record<string, string> = {
  'collaborations/collaborations.service.ts':
    '계약 전 협의 그만두기(drop)와 가게 협업의 취소(FUNDED → CANCELLED)',
  'conversations/conversations.service.ts': '메시지 요청 거절(INQUIRY)',
  'offers/offers.service.ts': '결제 전 가게 협업 취소',
  'safety/safety.service.ts': '차단으로 끝나는 계약 전 협업',
  'settlements/deadlines.service.ts': '가게 협업의 미제출 환급',
  'settlements/deliveries.service.ts':
    '가게 협업의 납품 확인(제공 혜택만 오퍼의 종료)',
  'settlements/submissions.service.ts':
    '납품 확인이 꺼진 때 가게 협업의 식사권만 즉시 정산(옛 길)',
};
const CALL = /\b(advance|advanceByOffer|advanceOrConflict|advanceOrFail)\(/;
const END_STAGE = /'(SETTLED|REFUNDED|CANCELLED|DROPPED)'/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

// 끝 단계로 옮기는 호출의 수. 파일 하나에 종료 길이 여럿이면 onEnded도 그만큼 있어야 한다.
function endSiteCount(source: string): number {
  const lines = source.split('\n');
  return lines.filter(
    (line, i) =>
      CALL.test(line) &&
      lines.slice(i, i + 9).some((nearby) => END_STAGE.test(nearby)),
  ).length;
}

function endsCollaborations(source: string): boolean {
  return endSiteCount(source) > 0;
}

function onEndedCount(source: string): number {
  return source.split('.onEnded(').length - 1;
}

describe('collaboration ending sites', () => {
  const sites = sourceFiles(SRC).filter(
    (path) => !path.includes(`${join('src', 'keep')}`),
  );

  it('finds the known ending sites', () => {
    const found = sites
      .filter((path) => endsCollaborations(readFileSync(path, 'utf8')))
      .map((path) => path.slice(SRC.length + 1))
      .sort();
    expect(found).toEqual([
      'collaborations/collaborations.service.ts',
      'conversations/conversations.service.ts',
      'offers/offers.service.ts',
      'ops/ops.service.ts',
      'safety/safety.service.ts',
      'settlements/deadlines.service.ts',
      'settlements/deliveries.service.ts',
      'settlements/settlements.service.ts',
      'settlements/submissions.service.ts',
      'settlements/view-report.service.ts',
    ]);
  });

  it('calls onEnded in every file that moves a collaboration to an end stage', () => {
    const missing = sites
      .map((path) => ({ path, source: readFileSync(path, 'utf8') }))
      .filter(
        ({ source }) =>
          endsCollaborations(source) && !source.includes('.onEnded('),
      )
      .map(({ path }) => path.slice(SRC.length + 1));
    expect(missing).toEqual([]);
  });
});

describe('collaboration ending sites, per call', () => {
  const sites = sourceFiles(SRC).filter(
    (path) => !path.includes(`${join('src', 'keep')}`),
  );

  it('calls onEnded at least as many times as a file has end-stage moves', () => {
    // 파일에 종료 지점이 둘 이상인데 하나만 onEnded를 부르는 퇴행을 잡는다(저장소를 우회한 쓰기는 못 본다).
    const short = sites
      .map((path) => ({ path, source: readFileSync(path, 'utf8') }))
      .filter(({ source }) => endSiteCount(source) > onEndedCount(source))
      .map(({ path, source }) => [
        path.slice(SRC.length + 1),
        endSiteCount(source),
        onEndedCount(source),
      ]);
    expect(short).toEqual([]);
  });
});

describe('draft cleanup registration after an ending', () => {
  const sites = sourceFiles(SRC).filter(
    (path) => !path.includes(`${join('src', 'keep')}`),
  );
  const relative = (path: string) => path.slice(SRC.length + 1);

  it('classifies every file that calls onEnded', () => {
    const callers = sites
      .filter((path) => readFileSync(path, 'utf8').includes('.onEnded('))
      .map(relative)
      .sort();
    expect(callers).toEqual(
      [
        ...Object.keys(CLEANUP_AFTER_COMMIT),
        ...Object.keys(NO_DRAFT_POSSIBLE),
      ].sort(),
    );
  });

  it('calls scheduleDraftCleanupAfterEnd in every file that registers after the commit', () => {
    const registrars = [...new Set(Object.values(CLEANUP_AFTER_COMMIT))];
    const missing = registrars.filter(
      (file) =>
        !readFileSync(join(SRC, file), 'utf8').includes(
          '.scheduleDraftCleanupAfterEnd(',
        ),
    );
    expect(missing).toEqual([]);
  });

  // 정산 길의 파일은 직접 올리지 않고 정산 마무리 단계(SettlementFinishService)에 맡긴다.
  // 그 단계를 부르는 호출이 사라지면 등록이 조용히 빠지므로 호출 자체와 마무리 단계의 연결을 본다.
  const DELEGATES: Record<string, RegExp> = {
    'settlements/settlements.service.ts': /finisher\.finish(Brand|Of)?\(/,
    'settlements/view-report.service.ts': /finisher\.finishOf\(/,
  };

  it('keeps the calls that hand a settlement over to the finish step', () => {
    const missing = Object.entries(DELEGATES)
      .filter(
        ([file, call]) => !call.test(readFileSync(join(SRC, file), 'utf8')),
      )
      .map(([file]) => file);
    expect(missing).toEqual([]);
  });

  it('registers the cleanup from the first line of finishBrand and routes brand contracts there', () => {
    const source = readFileSync(
      join(SRC, 'settlements', 'settlement-finish.service.ts'),
      'utf8',
    );
    const finishBrand = source.slice(source.indexOf('async finishBrand('));
    const firstCall = finishBrand
      .split('\n')
      .find((line) => line.includes('await '));
    expect(firstCall).toContain('scheduleDraftCleanupAfterEnd(');
    expect(source).toMatch(
      /kind === 'BRAND_CONTRACT'\) \{\s*await this\.finishBrand\(/,
    );
  });

  it('never registers the cleanup job from inside onEnded', () => {
    const source = readFileSync(
      join(SRC, 'keep', 'collaboration-endings.service.ts'),
      'utf8',
    );
    const onEnded = source.slice(
      source.indexOf('async onEnded('),
      source.indexOf('async scheduleDraftCleanupAfterEnd('),
    );
    expect(onEnded).not.toContain('.schedule(');
  });
});
