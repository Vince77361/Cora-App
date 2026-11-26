import '../../../core/time/kst.dart';
import '../../negotiation/domain/negotiation_repository.dart' show DropReason;
import '../../offer_terms/presentation/offer_terms_text.dart';
import '../domain/proposal.dart';

// 제안함(F3)과 제안 상세의 문구를 만드는 순수 함수들.

/// 줄 둘째 줄. 내 차례와 대기는 `판본 2 · 카드뉴스 1편`에 상대가 쓴 판본이면 `역제안 · `을, 가게 오퍼의 대기에는
/// 남은 기한과 상대가 봤으면 ` · 상대가 봤어요`를 붙이고, 끝난 제안은 어떻게 끝났는지를 말한다. 브랜드 계약의
/// 줄에는 기한 꼬리가 없다.
String rowSubtitle(InboxRow row) => switch (row) {
  ProposalRow() => _offerSubtitle(row),
  BrandContractRow() => _contractSubtitle(row),
};

String _contractSubtitle(BrandContractRow row) {
  if (row.group == ProposalGroup.ended) {
    return row.endKind == ProposalEndKind.agreed
        ? endedText(ProposalEndKind.agreed, null)
        : dropEndedText(row.myDropReason);
  }
  final base = '판본 ${row.version} · ${formatLabel(row.format)} ${row.pieces}편';
  return row.counter ? '역제안 · $base' : base;
}

/// 협의를 그만둔 줄의 설명. 내가 그만뒀으면 고른 이유를, 상대가 그만뒀으면(이유를 모른다) `협의 종료`만 적는다.
String dropEndedText(DropReason? mine) => switch (mine) {
  DropReason.schedule => '일정이 맞지 않아 종료',
  DropReason.budget => '예산이 맞지 않아 종료',
  DropReason.direction => '방향이 달라 종료',
  DropReason.other => '종료',
  null => '협의 종료',
};

/// 설계 2026-11-25 6장 [제안]: 보낸 쪽이 보는 읽음 표시.
const seenMark = '상대가 봤어요';

String _offerSubtitle(ProposalRow row) {
  if (row.group == ProposalGroup.ended) {
    return endedText(
      row.endKind,
      row.endReason,
      endedByMyBlock: row.endedByMyBlock,
    );
  }
  final base = '판본 ${row.version} · ${formatLabel(row.format)} ${row.pieces}편';
  final head = row.counter ? '역제안 · $base' : base;
  if (row.group != ProposalGroup.waiting) return head;
  final days = row.daysLeft;
  final withDays = days == null
      ? head
      : '$head · ${days == 0 ? '오늘' : '$days일'} 안에 답이 와요';
  // 서버는 수락·종료 뒤에도 읽음 기록을 남겨 두지만, 표시는 상대의 답을 기다리는 줄에만 한다.
  return row.seenByCounterpart
      ? '$withDays · ${_unbreakable(seenMark)}'
      : withDays;
}

/// 줄 안에서 갈리지 않는 덩어리. 한글은 글자 사이에서도 줄이 바뀌어 꼬리가 `상` / `대가 봤어요`로 갈렸다
/// (시뮬레이터). 글자 사이에 낱말 잇기 문자(U+2060), 띄어쓰기에 줄바꿈 없는 공백(U+00A0)을 넣는다. 둘 다 보이지
/// 않고 화면 읽기도 읽지 않는다(대화방 머리 요약과 같은 방법).
String _unbreakable(String text) => text.runes
    .map((r) => r == 0x20 ? '\u00A0' : String.fromCharCode(r))
    .join('\u2060');

/// 제안 상세의 상태 줄 `상대가 봤어요 · 11월 26일 14:30`(한국 시간). 상대의 답을 기다리는 제안에서 상대가 최신
/// 판본을 열어 봤을 때만 있고, 끝났거나 내 차례인 제안에는 없다.
String? seenLine(ProposalDetail detail) {
  final at = detail.seenAt;
  if (!detail.waiting || at == null) return null;
  final kst = toKst(at);
  final hh = kst.hour.toString().padLeft(2, '0');
  final mm = kst.minute.toString().padLeft(2, '0');
  return '$seenMark · ${kstMonthDay(at)} $hh:$mm';
}

/// 끝난 제안이 어떻게 끝났는지. 합의했으면 계약으로 간다는 말, 아니면 고른 사유. 내가 차단해 끝냈으면
/// `차단해서 종료`다. 상대가 차단해 끝낸 제안은 서버가 사유를 `이유 없이`로 주므로 보통의 `종료`와 같게 보인다
/// — 차단 사실은 상대에게 알리지 않는다(설계 R14, 2026-11-26 구현 Ruling). 사유가 없는 끝(사유 없이 취소된
/// 제안)도 `종료`다.
String endedText(
  ProposalEndKind? kind,
  EndReason? reason, {
  bool endedByMyBlock = false,
}) {
  switch (kind) {
    case ProposalEndKind.agreed:
      return '합의 완료 · 계약으로 이동';
    case ProposalEndKind.expired:
      return '기한이 지나 종료';
    case ProposalEndKind.ended:
    case null:
      if (endedByMyBlock) return '차단해서 종료';
      return switch (reason) {
        EndReason.schedule => '일정이 맞지 않아 종료',
        EndReason.terms => '조건이 맞지 않아 종료',
        EndReason.otherPartner => '다른 분과 진행해 종료',
        EndReason.noReason || null => '종료',
      };
  }
}

/// 줄 오른쪽 알약. `응답하기` / `대기` / `완료` / `종료`.
String rowBadge(InboxRow row) => switch (row.group) {
  ProposalGroup.myTurn => '응답하기',
  ProposalGroup.waiting => '대기',
  ProposalGroup.ended => row.endKind == ProposalEndKind.agreed ? '완료' : '종료',
};

/// 사유 시트의 선택지.
String endReasonLabel(EndReason reason) => switch (reason) {
  EndReason.schedule => '일정이 맞지 않아요',
  EndReason.terms => '조건이 맞지 않아요',
  EndReason.otherPartner => '다른 분과 진행해요',
  EndReason.noReason => '이유 없이 종료',
};
