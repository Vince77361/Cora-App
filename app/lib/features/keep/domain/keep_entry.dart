/// 보관함 줄의 상대가 누구인가. 서버 `counterpart.kind`와 같다(서버가 통합 2 전까지 내려 주는 브랜드 상대 줄은
/// 읽을 때 버린다).
enum CounterpartKind { store, creator }

/// 보관함의 탭 셋. 서버 `GET /keep-entries?tab=`의 값과 같다.
enum KeepTab { all, completed, dropped }

/// 줄의 종류: 협업을 끝낸 상대인가, 무산된 상대인가.
enum KeepKind { completed, dropped }

/// 무산된 줄의 사유. 앞 넷은 그만둔 본인이 고른 것이고 나머지는 협업이 끝난 경위다. 상대에게는 이 값이 가지 않는다.
enum KeepDropReason {
  schedule,
  budget,
  direction,
  other,
  endedByOther,
  cancelledInProgress,
  missedDeadline,
  haltedRefund,
}

/// 줄 아래의 다음 걸음 종류. 사장님의 오퍼 보내기, 크리에이터의 가게 지원하기다.
enum NextActionKind { sendOffer, applyStore }

/// 줄에서 바로 할 수 있는 다음 걸음. [targetId]는 걸음마다 크리에이터·가게 번호다.
class NextAction {
  const NextAction({required this.kind, required this.targetId});

  final NextActionKind kind;
  final String targetId;

  @override
  bool operator ==(Object other) =>
      other is NextAction && other.kind == kind && other.targetId == targetId;

  @override
  int get hashCode => Object.hash(kind, targetId);
}

/// 줄의 상대.
class KeepCounterpart {
  const KeepCounterpart({
    required this.userId,
    required this.kind,
    required this.name,
    this.photoUrl,
  });

  final String userId;
  final CounterpartKind kind;
  final String name;
  final String? photoUrl;
}

/// 서버 `KeepEntryModel`과 같은 항목. 내 줄만 있다.
class KeepEntry {
  const KeepEntry({
    required this.id,
    required this.collaborationId,
    required this.kind,
    required this.counterpart,
    required this.endedAt,
    required this.conversationId,
    this.dropReason,
    this.hasRetrospective = false,
    this.wantAgain,
    this.contextLabel = '',
    this.availableFrom,
    this.hopeFee,
    this.hasContract = false,
    this.canMakeGreeting = true,
    this.nextAction,
  });

  final String id;
  final String collaborationId;
  final KeepKind kind;
  final KeepDropReason? dropReason;
  final bool hasRetrospective;

  /// 회고에서 `새 제안 만들기`면 true, `이번만 할래요`면 false, 회고가 없으면 null.
  final bool? wantAgain;
  final KeepCounterpart counterpart;

  /// 줄의 협업이 어떤 일이었는지 한 줄(서버가 만든다). 화면 상태 문구에는 쓰지 않는다.
  final String contextLabel;

  /// 날짜만 있는 값(시각은 쓰지 않는다).
  final DateTime? availableFrom;
  final int? hopeFee;
  final DateTime endedAt;
  final bool hasContract;
  final String conversationId;

  /// 대화방이 닫히지 않았다. false이면 `재협업 메시지 만들기`가 꺼진다.
  final bool canMakeGreeting;
  final NextAction? nextAction;

  KeepEntry copyWith({
    DateTime? availableFrom,
    int? hopeFee,
    bool clearAvailableFrom = false,
    bool clearHopeFee = false,
  }) => KeepEntry(
    id: id,
    collaborationId: collaborationId,
    kind: kind,
    dropReason: dropReason,
    hasRetrospective: hasRetrospective,
    wantAgain: wantAgain,
    counterpart: counterpart,
    contextLabel: contextLabel,
    availableFrom: clearAvailableFrom
        ? null
        : (availableFrom ?? this.availableFrom),
    hopeFee: clearHopeFee ? null : (hopeFee ?? this.hopeFee),
    endedAt: endedAt,
    hasContract: hasContract,
    conversationId: conversationId,
    canMakeGreeting: canMakeGreeting,
    nextAction: nextAction,
  );
}
