// "최근 windowMs 동안 limit건까지" 센다. 서버가 여러 대여도 한 곳에서 세도록 저장소를 포트 뒤에 둔다.
// 확인과 기록은 한 번에(원자적으로) 일어나야 동시에 들어온 요청이 한도를 넘지 못한다.
// 저장소에 닿지 못하면 reject한다: 그때 막을지 통과시킬지는 부르는 쪽이 정한다.
export abstract class WindowCounterStore {
  // 한도 안이면 key에 1건을 센 뒤 true, 가득 찼으면 세지 않고 false.
  abstract tryAcquire(
    key: string,
    nowMs: number,
    limit: number,
    windowMs: number,
  ): Promise<boolean>;

  // 가장 최근에 센 1건을 되돌린다. 센 것이 없으면 아무 일도 하지 않는다.
  abstract release(key: string): Promise<void>;
}
