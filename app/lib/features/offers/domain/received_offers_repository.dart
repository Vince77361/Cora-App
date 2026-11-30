import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../proposals/domain/proposal.dart' show EndReason;
import 'received_offer.dart';

/// 크리에이터가 받은 오퍼를 읽고 답하는 포트.
abstract class ReceivedOffersRepository {
  /// 새 오퍼: 답을 기다리는 오퍼와 방금 거절해 되돌릴 수 있는 오퍼. 도착한 순서다.
  Future<List<ReceivedOffer>> fetchNew();

  /// [version]은 화면이 보고 있는 판본 번호다. 최신이 아니면 서버가 409 STALE_VERSION으로 거절한다.
  Future<void> accept(String id, int version);

  /// 거절은 이유를 고르는 즉시 서버에 저장된다. 30초 안에는 [undoDecline]으로 되돌린다. [reason]은 서버가
  /// 광고주에게 보이지 않게 감춘다(제안함의 내 끝난 줄에서만 보인다). 거절은 협의 종료와 같은 사유 넷을 쓴다.
  Future<void> decline(String id, EndReason reason);
  Future<void> undoDecline(String id);

  /// 카드에 오퍼의 최신 판본 [version]이 보였다고 알린다("상대가 봤어요"). 서버는 차례인 쪽의 최신 판본일 때만
  /// 기록한다. 실패해도 화면은 아무것도 알리지 않는다.
  Future<void> markSeen(String id, int version);
}

/// 서버에 닿지 못했거나 서버가 거절했다. 409(이미 처리됐거나 수락할 수 없는 오퍼)만 서버가 화면에 보이라고 보낸
/// 문구를 [message]에 담는다.
class ReceivedOffersFailure implements Exception {
  const ReceivedOffersFailure({
    this.conflict = false,
    this.staleVersion,
    this.message,
  });

  /// 서버가 409로 답했다(이미 처리된 오퍼).
  final bool conflict;

  /// 수락하려던 판본이 최신이 아니다(409 `STALE_VERSION`). 서버가 알려 준 최신 판본 번호다.
  final int? staleVersion;

  /// 409에 서버가 실어 보낸 문구(예: 납품일이 너무 가까워 수락할 수 없어요). 없으면 화면이 일반 문구를 쓴다.
  final String? message;

  @override
  String toString() =>
      'ReceivedOffersFailure(conflict: $conflict, staleVersion: $staleVersion)';
}

/// 기본값은 일부러 던진다. main.dart가 API 구현으로, 테스트가 가짜로 바꿔 끼운다.
final receivedOffersRepositoryProvider = Provider<ReceivedOffersRepository>(
  (ref) => throw UnimplementedError(
    'receivedOffersRepositoryProvider must be overridden',
  ),
);
