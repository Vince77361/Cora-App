/// 초안 올리기가 끝나 14로 갈 때 `extra`로 넘기는 값. 14가 `초안 v{n}을 올렸어요. 브랜드에게 알렸어요.`를 보인다.
class DraftArrival {
  const DraftArrival(this.version);

  final int version;
}
