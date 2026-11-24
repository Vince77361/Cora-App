/// 회고에서 고르는 항목. 서버의 `RetroChip`과 같은 열여섯 개다. 앞 여덟은 크리에이터가 상대를 돌아보는 항목이고,
/// 뒤 여덟은 맡기는 쪽(브랜드·가게 사장님)이 크리에이터를 돌아보는 항목이다.
enum RetroChip {
  freedom,
  fastFeedback,
  accurateInfo,
  paymentPromise,
  delivery,
  trialPeriod,
  revisionCount,
  creatorResponseSpeed,
  quality,
  onSchedule,
  communication,
  understanding,
  schedule,
  revisionProcess,
  commissionerResponseSpeed,
  terms,
}

/// 회고를 쓰는 쪽. 크리에이터와 맡기는 쪽(브랜드·사장님)의 항목이 다르다.
enum RetroRole { creator, commissioner }

/// 한 역할이 고를 수 있는 항목 여덟 개: `잘 맞았던 점` 넷과 `다음엔 바꾸고 싶은 점` 넷.
class RetroChips {
  const RetroChips({required this.good, required this.change});

  final List<RetroChip> good;
  final List<RetroChip> change;

  bool contains(RetroChip chip) => good.contains(chip) || change.contains(chip);
}

/// [role]이 고를 수 있는 항목. 서버 `chipsFor`와 같은 순서(캔버스 순서)다.
RetroChips chipsFor(RetroRole role) => switch (role) {
  RetroRole.creator => const RetroChips(
    good: [
      RetroChip.freedom,
      RetroChip.fastFeedback,
      RetroChip.accurateInfo,
      RetroChip.paymentPromise,
    ],
    change: [
      RetroChip.delivery,
      RetroChip.trialPeriod,
      RetroChip.revisionCount,
      RetroChip.creatorResponseSpeed,
    ],
  ),
  RetroRole.commissioner => const RetroChips(
    good: [
      RetroChip.quality,
      RetroChip.onSchedule,
      RetroChip.communication,
      RetroChip.understanding,
    ],
    change: [
      RetroChip.schedule,
      RetroChip.revisionProcess,
      RetroChip.commissionerResponseSpeed,
      RetroChip.terms,
    ],
  ),
};
