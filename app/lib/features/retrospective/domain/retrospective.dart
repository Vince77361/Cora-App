import '../../keep/domain/keep_entry.dart';
import 'retro_chip.dart';

/// `새 제안 만들기`가 여는 화면.
enum NewProposalScreen {
  /// 보상·예산 설정(F1). 맡기는 쪽이 크리에이터에게 낸다.
  f1,

  /// 내 방식으로 제안(F6). 크리에이터가 가게에게 낸다.
  f6,
}

/// `새 제안 만들기`가 열 곳과 그 받는 사람. 서버가 요청한 사람 기준으로 계산하고, 회고의 값은 들어 있지 않다.
class NewProposalTarget {
  const NewProposalTarget({
    required this.screen,
    required this.recipientKind,
    required this.recipientId,
  });

  final NewProposalScreen screen;
  final CounterpartKind recipientKind;
  final String recipientId;
}

/// 서버 `RetrospectiveModel`과 같은 항목. 내 회고만 있다.
class Retrospective {
  const Retrospective({
    required this.collaborationId,
    required this.counterpartName,
    required this.goodPoints,
    required this.changePoints,
    required this.wantAgain,
    required this.updatedAt,
    this.nextAvailableFrom,
    this.nextHopeFee,
    this.newProposal,
  });

  final String collaborationId;
  final String counterpartName;
  final List<RetroChip> goodPoints;
  final List<RetroChip> changePoints;

  /// 날짜만 있는 값.
  final DateTime? nextAvailableFrom;
  final int? nextHopeFee;
  final bool wantAgain;
  final DateTime updatedAt;

  /// 지금 새 제안을 보낼 수 있으면 그 곳. 없으면 null이다(차단, 열린 오퍼 등).
  final NewProposalTarget? newProposal;
}

/// 회고를 저장하며 보내는 값. 두 버튼이 각각 저장하므로 [wantAgain]이 버튼을 가른다.
class RetrospectiveInput {
  const RetrospectiveInput({
    required this.goodPoints,
    required this.changePoints,
    required this.wantAgain,
    this.nextAvailableFrom,
    this.nextHopeFee,
  });

  final List<RetroChip> goodPoints;
  final List<RetroChip> changePoints;
  final DateTime? nextAvailableFrom;
  final int? nextHopeFee;
  final bool wantAgain;
}
