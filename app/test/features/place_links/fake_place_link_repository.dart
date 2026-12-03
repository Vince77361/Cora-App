import 'package:cora/features/place_links/domain/place_link_card.dart';
import 'package:cora/features/place_links/domain/place_link_repository.dart';

/// 확인 카드 한 장의 견본. 기본은 대기 중인 글이다.
PlaceLinkCard placeLinkCard({
  String id = 'link-1',
  PlaceLinkStatus status = PlaceLinkStatus.pending,
  String? refName = '하루카페',
  String? refAddress = '서울 성동구 아차산로 33',
  String postUrl = 'https://blog.naver.com/coratest/place-confirm1',
  String storeName = '한그릇 라멘',
}) => PlaceLinkCard(
  id: id,
  status: status,
  refName: refName,
  refAddress: refAddress,
  postUrl: postUrl,
  storeName: storeName,
);

/// 손으로 쓴 가짜 확인 카드 저장소. 서버가 가진 대기 줄을 흉내 내고 실패를 정한다.
class FakePlaceLinkRepository implements PlaceLinkRepository {
  FakePlaceLinkRepository({List<PlaceLinkCard>? cards}) : cards = [...?cards];

  /// 서버에 있는 대기 줄(최신순).
  final List<PlaceLinkCard> cards;

  /// 설정하면 답하는 호출이 이 실패를 던진다.
  PlaceLinkFailure? answerFailure;

  /// 설정하면 [pending]이 이 실패를 던진다.
  PlaceLinkFailure? pendingFailure;

  int pendingCalls = 0;

  /// 답한 기록: `confirm`, `reject`, `unlink`.
  final answered = <({String id, String answer})>[];

  @override
  Future<List<PlaceLinkCard>> pending() async {
    pendingCalls++;
    final failure = pendingFailure;
    if (failure != null) throw failure;
    return [...cards];
  }

  @override
  Future<PlaceLinkCard> confirm(String id) =>
      _answer(id, 'confirm', PlaceLinkStatus.linked);

  @override
  Future<PlaceLinkCard> reject(String id) =>
      _answer(id, 'reject', PlaceLinkStatus.rejected);

  @override
  Future<PlaceLinkCard> unlink(String id) =>
      _answer(id, 'unlink', PlaceLinkStatus.rejected);

  Future<PlaceLinkCard> _answer(
    String id,
    String answer,
    PlaceLinkStatus status,
  ) async {
    answered.add((id: id, answer: answer));
    final failure = answerFailure;
    if (failure != null) throw failure;
    final index = cards.indexWhere((card) => card.id == id);
    final base = index == -1 ? placeLinkCard(id: id) : cards.removeAt(index);
    return PlaceLinkCard(
      id: base.id,
      status: status,
      refName: base.refName,
      refAddress: base.refAddress,
      postUrl: base.postUrl,
      storeName: base.storeName,
    );
  }
}
