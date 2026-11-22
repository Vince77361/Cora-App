import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// 협업을 끝 단계(SETTLED, REFUNDED, CANCELLED, DROPPED)로 옮기는 곳은 모두 CollaborationEndingsService.onEnded를 불러야
// 양쪽 보관함 줄이 생긴다. 새로 끝내는 길을 더하고 onEnded를 빼먹으면 이 시험이 파일 이름을 짚어 실패한다.
// 파일 단위로 보는 거친 안전망이다: advance 계열 호출 바로 뒤(8줄 안)에 끝 단계 글자가 있으면 끝내는 곳으로 본다.
const SRC = join(__dirname, '..');
const CALL = /\b(advance|advanceByOffer|advanceOrConflict|advanceOrFail)\(/;
const END_STAGE = /'(SETTLED|REFUNDED|CANCELLED|DROPPED)'/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

function endsCollaborations(source: string): boolean {
  const lines = source.split('\n');
  return lines.some(
    (line, i) =>
      CALL.test(line) &&
      lines.slice(i, i + 9).some((nearby) => END_STAGE.test(nearby)),
  );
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
