// 두 사람 쌍의 advisory lock 키. 차단과, 그 쌍 사이에 열린 제안을 만들거나 되살리는 일(오퍼 보내기·가게 페이지 제안·거절 되돌리기)을
// 한 줄로 세운다. 줄을 세우지 않으면 차단 트랜잭션이 아직 커밋되지 않은 새 오퍼를 보지 못해, 차단 뒤에도 열린 제안과 열린 방이 남는다.
// 누가 먼저 오든 같은 키여야 하므로 두 id를 정렬한다. 여러 모듈의 저장소가 같은 키를 써야 해서 공용 자리에 둔다.
export function blockPairLockKey(a: string, b: string): string {
  return `block-pair:${[a, b].sort().join(':')}`;
}
