import 'package:cora/features/keep/domain/keep_entry.dart';
import 'package:cora/features/retrospective/domain/retro_chip.dart';
import 'package:cora/features/retrospective/domain/retrospective.dart';
import 'package:cora/features/retrospective/domain/retrospective_repository.dart';

/// 새 제안을 열 수 있는 사장님의 기본 곳: 크리에이터에게 F1.
const f1ToCreator = NewProposalTarget(
  screen: NewProposalScreen.f1,
  recipientKind: CounterpartKind.creator,
  recipientId: 'creator-1',
);

/// 손으로 쓴 가짜 회고 저장소. 서버처럼 저장하면 그 회고를 돌려주고, 같은 협업을 다시 읽으면 저장한 값이 나온다.
class FakeRetrospectiveRepository implements RetrospectiveRepository {
  FakeRetrospectiveRepository({
    this.mine,
    this.newProposal = f1ToCreator,
    this.counterpartName = '모아 스튜디오',
  });

  Retrospective? mine;

  /// 저장 응답의 `newProposal`. null이면 지금은 새 제안을 보낼 수 없는 상대다.
  NewProposalTarget? newProposal;
  String counterpartName;
  bool failFetch = false;

  /// 설정하면 저장이 이 오류로 실패한다.
  RetrospectiveFailure? failSave;

  final saves = <({String id, RetrospectiveInput input})>[];

  @override
  Future<Retrospective?> fetchMine(String collaborationId) async {
    if (failFetch) throw const RetrospectiveFailure();
    return mine;
  }

  @override
  Future<Retrospective> save(
    String collaborationId,
    RetrospectiveInput input,
  ) async {
    final error = failSave;
    if (error != null) throw error;
    saves.add((id: collaborationId, input: input));
    return mine = Retrospective(
      collaborationId: collaborationId,
      counterpartName: counterpartName,
      goodPoints: input.goodPoints,
      changePoints: input.changePoints,
      nextAvailableFrom: input.nextAvailableFrom,
      nextHopeFee: input.nextHopeFee,
      wantAgain: input.wantAgain,
      updatedAt: DateTime.utc(2026, 11, 25, 3),
      newProposal: newProposal,
    );
  }
}

/// 이미 남긴 크리에이터의 회고(캔버스 15의 처음 값: 잘 맞은 점 둘, 바꾸고 싶은 점 둘).
Retrospective savedRetrospective({
  String collaborationId = 'c0ffee11-aaaa-bbbb-cccc-000000000015',
  List<RetroChip> good = const [RetroChip.freedom, RetroChip.fastFeedback],
  List<RetroChip> change = const [RetroChip.delivery, RetroChip.trialPeriod],
  DateTime? availableFrom,
  int? hopeFee = 400000,
  bool wantAgain = true,
  NewProposalTarget? newProposal = f1ToCreator,
}) => Retrospective(
  collaborationId: collaborationId,
  counterpartName: '모아 스튜디오',
  goodPoints: good,
  changePoints: change,
  nextAvailableFrom: availableFrom ?? DateTime(2026, 12, 1),
  nextHopeFee: hopeFee,
  wantAgain: wantAgain,
  updatedAt: DateTime.utc(2026, 11, 24, 3),
  newProposal: newProposal,
);
