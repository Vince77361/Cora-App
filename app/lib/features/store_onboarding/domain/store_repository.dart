import '../../offer_terms/domain/offer_terms.dart';
import '../../place_links/domain/place_link_card.dart';
import 'my_store.dart';
import 'naver_place.dart';
import 'source_link.dart';

/// 내 가게를 서버와 주고받는 포트.
abstract class StoreRepository {
  /// 내 가게. 아직 만들지 않았으면 null.
  Future<MyStore?> fetchMine();

  /// [links]를 분석해 등록 중인 가게를 만든다(이미 있으면 덮어쓴다). 읽지 못해도 빈 가게로 이어
  /// 가며 `analysisFailed`가 true다. 체험단 후기 글이 가리키는 곳이 내 가게인지 사장님에게 물어야 하면
  /// `placeLinkCard`에 확인 카드가 담긴다(없으면 null).
  Future<({MyStore store, bool analysisFailed, PlaceLinkCard? placeLinkCard})>
  analyze(List<SourceLink> links);

  /// 링크 없이 [store]로 등록 중인 가게를 만든다(이미 있으면 덮어쓴다. 링크는 남는다). 이미 공개한
  /// 가게면 [StoreFailure.isConflict].
  Future<MyStore> createManually(ManualStore store);

  /// [name]과 같은 이름의 가게(지점)들. 서버가 못 찾으면 빈 목록이다.
  Future<List<StoreBranch>> findBranches(String name);

  /// 네이버 지역 검색으로 [name]([area]는 동네, 없으면 이름만)의 가게 후보를 최대 5곳 찾는다. 못 찾으면
  /// 빈 목록이다. 요청이 너무 많으면 [StoreFailure.isRateLimited].
  Future<List<NaverPlace>> searchNaverPlaces(String name, {String? area});

  /// 고른 후보([placeKey])로 등록 중인 가게를 만든다(이미 있으면 덮어쓴다). 서버가 키로 다시 찾아
  /// 확인하므로 사라진 후보면 [StoreFailure.isNotFound], 다른 계정이 이미 공개한 가게면
  /// [StoreFailure.isPlaceTaken]이다. [name]과 [area]는 찾을 때 쓴 값 그대로 보낸다.
  Future<MyStore> createFromNaver({
    required String name,
    String? area,
    required String placeKey,
  });

  Future<MyStore> update(StoreEdit edit);

  /// 등록 단계를 [step]으로 올린다. 같거나 앞 단계면 그대로다.
  Future<MyStore> advance(StoreOnboardingStep step);

  Future<MyStore> setDefaultTerms(OfferTerms terms);

  Future<MyStore> publish();
}

/// 서버에 닿지 않았거나 서버가 거절했다. 서버 응답의 문구는 담지 않는다.
class StoreFailure implements Exception {
  const StoreFailure({
    this.isConflict = false,
    this.isRateLimited = false,
    this.isPlaceTaken = false,
    this.isNotFound = false,
  });

  /// 이미 공개한 가게를 다시 만들려는 것처럼 지금 상태에서는 할 수 없는 일(409). 다른 계정이 이미
  /// 공개한 장소([isPlaceTaken])도 409라 이것도 true다.
  final bool isConflict;

  /// 고른 장소를 다른 계정이 이미 공개했다(409이며 `details.reason`이 `PLACE_TAKEN`).
  final bool isPlaceTaken;

  /// 찾는 것이 없다(404). 고른 후보가 그사이 검색 결과에서 사라진 경우 등.
  final bool isNotFound;

  /// 요청이 너무 많다(429).
  final bool isRateLimited;

  @override
  String toString() =>
      'StoreFailure(conflict: $isConflict, rateLimited: $isRateLimited, '
      'placeTaken: $isPlaceTaken, notFound: $isNotFound)';
}
