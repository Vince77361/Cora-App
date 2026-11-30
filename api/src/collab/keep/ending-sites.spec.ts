import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// 협업을 끝 단계(SETTLED, REFUNDED, CANCELLED, DROPPED)로 옮기는 곳은 모두 CollaborationEndingsService.onEnded를 불러야
// 양쪽 보관함 줄이 생긴다. 새로 끝내는 길을 더하고 onEnded를 빼먹으면 이 시험이 파일 이름을 짚어 실패한다.
// 파일 단위로 보는 거친 안전망이다: advance 계열 호출 바로 뒤(8줄 안)에 끝 단계 글자가 있으면 끝내는 곳으로 본다.
// 이 파일은 src/collab/keep에 있다. 두 단계 위가 src 전체라 모든 묶음의 파일을 훑는다.
const SRC = join(__dirname, '..', '..');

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
    (path) => !path.includes(`${join('src', 'collab', 'keep')}`),
  );

  it('finds the known ending sites', () => {
    const found = sites
      .filter((path) => endsCollaborations(readFileSync(path, 'utf8')))
      .map((path) => path.slice(SRC.length + 1))
      .sort();
    expect(found).toEqual([
      'admin/ops/ops.service.ts',
      'collab/collaborations/collaborations.service.ts',
      'collab/offers/offers.service.ts',
      'money/settlements/deadlines.service.ts',
      'money/settlements/deliveries.service.ts',
      'money/settlements/settlements.service.ts',
      'money/settlements/submissions.service.ts',
      'money/settlements/view-report.service.ts',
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
    (path) => !path.includes(`${join('src', 'collab', 'keep')}`),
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

// 정산 길의 파일은 정산 마무리 단계(SettlementFinishService)에 지급·알림을 맡긴다.
// 그 단계를 부르는 호출이 사라지면 마무리가 조용히 빠지므로 호출 자체를 본다.
describe('settlement hand-off after an ending', () => {
  const DELEGATES: Record<string, RegExp> = {
    'money/settlements/settlements.service.ts': /finisher\.finish(Brand|Of)?\(/,
    'money/settlements/view-report.service.ts': /finisher\.finishOf\(/,
  };

  it('keeps the calls that hand a settlement over to the finish step', () => {
    const missing = Object.entries(DELEGATES)
      .filter(
        ([file, call]) => !call.test(readFileSync(join(SRC, file), 'utf8')),
      )
      .map(([file]) => file);
    expect(missing).toEqual([]);
  });
});
