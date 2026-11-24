import 'dart:async';

import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/keep/domain/keep_repository.dart';
import 'package:cora/features/keep/presentation/proposal_launcher.dart';
import 'package:flutter/widgets.dart';

const keepCollabId = 'c0ffee11-aaaa-bbbb-cccc-0000000000d5';

/// 보관함 줄 하나의 견본. 기본은 협업 완료 + 비공개 회고가 저장된 줄(NKeepList의 `모아 스튜디오`)이다.
KeepEntry keepEntry({
  String id = 'keep-1',
  String name = '모아 스튜디오',
  CounterpartKind counterpartKind = CounterpartKind.store,
  KeepKind kind = KeepKind.completed,
  KeepDropReason? dropReason,
  bool hasRetrospective = true,
  bool? wantAgain = true,
  DateTime? availableFrom,
  int? hopeFee,
  bool hasContract = false,
  bool canMakeGreeting = true,
  NextAction? nextAction,
  String? photoUrl,
  String conversationId = 'conv-1',
  String collaborationId = keepCollabId,
}) => KeepEntry(
  id: id,
  collaborationId: collaborationId,
  kind: kind,
  dropReason: dropReason,
  hasRetrospective: hasRetrospective,
  wantAgain: wantAgain,
  counterpart: KeepCounterpart(
    userId: 'user-$id',
    kind: counterpartKind,
    name: name,
    photoUrl: photoUrl,
  ),
  contextLabel: '릴스 1편',
  availableFrom: availableFrom ?? DateTime(2026, 12, 1),
  hopeFee: hopeFee ?? 400000,
  endedAt: DateTime.utc(2026, 11, 20, 3),
  hasContract: hasContract,
  conversationId: conversationId,
  canMakeGreeting: canMakeGreeting,
  nextAction: nextAction,
);

/// 캔버스 D5의 세 줄: 협업 완료 한 줄, 무산 두 줄.
List<KeepEntry> canvasKeepEntries() => [
  keepEntry(),
  keepEntry(
    id: 'keep-2',
    name: '결 리빙',
    counterpartKind: CounterpartKind.brand,
    kind: KeepKind.dropped,
    dropReason: KeepDropReason.schedule,
    hasRetrospective: false,
    wantAgain: null,
    availableFrom: DateTime(2026, 12, 15),
    conversationId: 'conv-2',
  ),
  keepEntry(
    id: 'keep-3',
    name: '오늘의 잔',
    counterpartKind: CounterpartKind.brand,
    kind: KeepKind.dropped,
    dropReason: KeepDropReason.budget,
    hasRetrospective: false,
    wantAgain: null,
    hopeFee: 250000,
    conversationId: 'conv-3',
  ),
];

/// 손으로 쓴 가짜 보관함 저장소. 서버처럼 탭에 따라 줄을 거르고(`이번만 할래요`로 저장한 완료 줄은 전체에서 뺀다) 편집을 받는다.
class FakeKeepRepository implements KeepRepository {
  FakeKeepRepository({List<KeepEntry>? entries})
    : entries = entries ?? canvasKeepEntries();

  List<KeepEntry> entries;
  bool failFetch = false;
  bool failUpdate = false;

  /// 설정하면 인사 글 만들기가 이 오류로 실패한다.
  KeepFailure? failGreeting;
  String greetingText = '안녕하세요, 지난 협업 즐거웠어요. 다시 함께하고 싶어요.';

  final fetchedTabs = <KeepTab>[];
  final updates = <({String id, DateTime? availableFrom, int? hopeFee})>[];
  final greetings = <String>[];

  @override
  Future<List<KeepEntry>> fetch(KeepTab tab) async {
    fetchedTabs.add(tab);
    if (failFetch) throw const KeepFailure();
    return [
      for (final e in entries)
        if (switch (tab) {
          KeepTab.all => e.kind == KeepKind.dropped || e.wantAgain != false,
          KeepTab.completed => e.kind == KeepKind.completed,
          KeepTab.dropped => e.kind == KeepKind.dropped,
        })
          e,
    ];
  }

  @override
  Future<KeepEntry> update(
    String id, {
    DateTime? availableFrom,
    int? hopeFee,
    bool clearAvailableFrom = false,
    bool clearHopeFee = false,
  }) async {
    if (failUpdate) throw const KeepFailure();
    updates.add((
      id: id,
      availableFrom: clearAvailableFrom ? null : availableFrom,
      hopeFee: clearHopeFee ? null : hopeFee,
    ));
    late KeepEntry updated;
    entries = [
      for (final e in entries)
        if (e.id == id)
          updated = e.copyWith(
            availableFrom: availableFrom,
            hopeFee: hopeFee,
            clearAvailableFrom: clearAvailableFrom,
            clearHopeFee: clearHopeFee,
          )
        else
          e,
    ];
    return updated;
  }

  @override
  Future<({String conversationId, String text})> makeGreeting(String id) async {
    final error = failGreeting;
    if (error != null) throw error;
    greetings.add(id);
    final entry = entries.firstWhere((e) => e.id == id);
    return (conversationId: entry.conversationId, text: greetingText);
  }
}

/// 제안 화면을 열지 않고 어디를 어떤 받는 사람으로 열려 했는지만 기록하는 가짜.
class FakeProposalLauncher implements ProposalLauncher {
  /// 설정하면 제안 화면을 여는 호출이 이 약속이 끝날 때까지 돌아오지 않는다(제안 화면이 열려 있는 동안).
  Completer<void>? gate;

  final opened = <String>[];
  final calls = <({String kind, String id, String? name, String? photoUrl})>[];

  @override
  Future<void> openOffer(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  }) async {
    opened.add('offer:$creatorId');
    calls.add((
      kind: 'offer',
      id: creatorId,
      name: creatorName,
      photoUrl: photoUrl,
    ));
    await gate?.future;
  }

  @override
  Future<void> openBrandProposal(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  }) async {
    opened.add('brand:$creatorId');
    calls.add((
      kind: 'brand',
      id: creatorId,
      name: creatorName,
      photoUrl: photoUrl,
    ));
    await gate?.future;
  }

  @override
  Future<void> openStoreProposal(
    BuildContext context, {
    required String storeId,
  }) async {
    opened.add('store:$storeId');
    calls.add((kind: 'store', id: storeId, name: null, photoUrl: null));
  }
}
