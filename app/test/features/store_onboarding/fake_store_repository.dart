import 'dart:async';

import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/place_links/domain/place_link_card.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart';
import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:cora/features/store_onboarding/domain/source_link.dart';
import 'package:cora/features/store_onboarding/domain/store_repository.dart';
import 'package:cora/features/trial_compare/domain/trial_info.dart';

/// 캔버스 A3의 견본 가게(`한그릇 라멘`).
MyStore sampleStore({
  StoreStatus status = StoreStatus.draft,
  StoreOnboardingStep step = StoreOnboardingStep.page,
  String? name = '한그릇 라멘',
  String? regionSido = '서울특별시',
  String? regionSigungu = '성동구',
  String? intro = '진한 국물을 12시간 끓이는 작은 라멘집이에요. 김이 오르는 첫 숟가락 장면을 담아주세요.',
  String? coverPhotoUrl,
  String? address,
  List<String> naverFilledFields = const [],
  List<SourceLink>? sourceLinks,
  String? publicUrl = 'cora.page/l/hangeureut-ramen',
  List<String> tags = const ['진한국물', '바좌석', '조용한오후'],
  List<String> customerPhrases = const ['국물이 진해요', '혼밥하기 좋아요'],
  String? recruitLine,
  TrialInfo? trialInfo,
  TrialBannerKind? trialBanner,
  OfferTerms? defaultTerms,
  bool reservationRequired = false,
}) => MyStore(
  id: 'store-1',
  status: status,
  onboardingStep: step,
  industry: IndustryCategory.foodCafe,
  name: name,
  category: '라멘집',
  neighborhood: '성수동',
  regionSido: regionSido,
  regionSigungu: regionSigungu,
  address: address,
  naverFilledFields: naverFilledFields,
  coverPhotoUrl: coverPhotoUrl,
  signatureMenu: '돈코츠 라멘 11,000원',
  hours: '11:30 – 21:00',
  seats: '18석, 바 좌석',
  bestShootingTime: '오후 3시 – 5시',
  intro: intro,
  slug: publicUrl?.split('/').last,
  publicUrl: publicUrl,
  tags: tags,
  customerPhrases: customerPhrases,
  recruitLine: recruitLine,
  trialInfo: trialInfo,
  trialBanner: trialBanner,
  defaultTerms: defaultTerms,
  reservationRequired: reservationRequired,
  sourceLinks:
      sourceLinks ??
      const [
        SourceLink(
          kind: SourceLinkKind.naverMap,
          url: 'https://naver.me/abc',
          summary: '사진 12장, 메뉴 8개 찾음',
        ),
      ],
);

/// 캔버스 F7의 지점 견본(`성수점`, `합정점`).
const sampleBranches = [
  StoreBranch(
    label: '성수점',
    address: '서울 성동구 성수이로 100',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
  ),
  StoreBranch(
    label: '합정점',
    address: '서울 마포구 양화로 45',
    neighborhood: '합정동',
    regionSido: '서울특별시',
    regionSigungu: '마포구',
  ),
];

/// 네이버 검색 후보 견본(`한그릇 라멘` 성수점·합정점). 실제 응답처럼 `name`이 제목 전체이고 `branchLabel`은
/// 그 이름 끝의 꼬리다(서버 `naver-place.mapper`).
const sampleNaverPlaces = [
  NaverPlace(
    placeKey: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    name: '한그릇 라멘 성수점',
    category: '라멘',
    address: '서울 성동구 성수이로 100',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    branchLabel: '성수점',
  ),
  NaverPlace(
    placeKey: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    name: '한그릇 라멘 합정점',
    category: '라멘',
    address: '서울 마포구 양화로 45',
    neighborhood: '합정동',
    regionSido: '서울특별시',
    regionSigungu: '마포구',
    branchLabel: '합정점',
  ),
];

/// 링크를 읽지 못해 만들어진 빈 가게(링크만 있고 요약이 없다).
MyStore emptyStore({List<SourceLink> links = const []}) => MyStore(
  id: 'store-1',
  status: StoreStatus.draft,
  onboardingStep: StoreOnboardingStep.page,
  industry: IndustryCategory.foodCafe,
  sourceLinks: links,
);

/// 네이버로 만든 직후의 가게(N5): 이름·업종·주소·지역을 후보에서 채웠고 항목 칸은 비어 있다.
/// 링크를 읽지 않았으므로 링크 요약이 없다.
MyStore naverStore({
  List<String> naverFilledFields = const [
    'name',
    'category',
    'industry',
    'address',
    'region',
  ],
  String? name = '한그릇 라멘',
  String? address = '서울 성동구 성수이로 100',
  String? coverPhotoUrl,
  List<SourceLink>? sourceLinks,
}) => MyStore(
  id: 'store-1',
  status: StoreStatus.draft,
  onboardingStep: StoreOnboardingStep.page,
  industry: IndustryCategory.foodCafe,
  name: name,
  category: '라멘',
  neighborhood: '성수동2가',
  regionSido: '서울특별시',
  regionSigungu: '성동구',
  address: address,
  naverFilledFields: naverFilledFields,
  coverPhotoUrl: coverPhotoUrl,
  // 서버 `from-naver`는 지도 링크를 이 고정 요약과 함께 저장한다(링크를 읽은 것이 아니다).
  sourceLinks:
      sourceLinks ??
      const [
        SourceLink(
          kind: SourceLinkKind.naverMap,
          url: 'https://map.naver.com/p/entry/place/1',
          summary: naverFoundSummary,
        ),
      ],
  slug: 'hangeureut-ramen',
  publicUrl: 'cora.page/l/hangeureut-ramen',
);

/// [s]에서 일부만 바꾼 사본(가짜 저장소가 서버의 갱신을 흉내 낼 때 쓴다).
MyStore _copy(
  MyStore s, {
  StoreOnboardingStep? step,
  IndustryCategory? industry,
  String? name,
  String? category,
  String? neighborhood,
  String? regionSido,
  String? regionSigungu,
  String? address,
  String? signatureMenu,
  String? hours,
  String? seats,
  String? bestShootingTime,
  String? intro,
  List<String>? tags,
  List<String>? customerPhrases,
  String? recruitLine,
  StoreStatus? status,
  List<String>? naverFilledFields,
  bool replaceTrial = false,
  TrialInfo? trialInfo,
  TrialBannerKind? trialBanner,
  bool? reservationRequired,
}) => MyStore(
  id: s.id,
  status: status ?? s.status,
  onboardingStep: step ?? s.onboardingStep,
  industry: industry ?? s.industry,
  name: name ?? s.name,
  category: category ?? s.category,
  neighborhood: neighborhood ?? s.neighborhood,
  regionSido: regionSido ?? s.regionSido,
  regionSigungu: regionSigungu ?? s.regionSigungu,
  // 서버는 빈 글자 주소를 지운다(null).
  address: address == null ? s.address : (address.isEmpty ? null : address),
  naverFilledFields: naverFilledFields ?? s.naverFilledFields,
  coverPhotoUrl: s.coverPhotoUrl,
  signatureMenu: signatureMenu ?? s.signatureMenu,
  hours: hours ?? s.hours,
  seats: seats ?? s.seats,
  bestShootingTime: bestShootingTime ?? s.bestShootingTime,
  intro: intro ?? s.intro,
  defaultTerms: s.defaultTerms,
  sourceLinks: s.sourceLinks,
  slug: s.slug,
  publicUrl: s.publicUrl,
  tags: tags ?? s.tags,
  customerPhrases: customerPhrases ?? s.customerPhrases,
  recruitLine: recruitLine ?? s.recruitLine,
  // 체험단 정보는 지울 수 있어야 해서 [replaceTrial]일 때만 바꾼다(null이 지운다는 뜻).
  trialInfo: replaceTrial ? trialInfo : s.trialInfo,
  trialBanner: replaceTrial ? trialBanner : s.trialBanner,
  reservationRequired: reservationRequired ?? s.reservationRequired,
);

/// 서버가 체험단 줄과 계약 정보를 바꾼 것을 흉내 낸다.
MyStore withTrial(MyStore s, {TrialInfo? info, TrialBannerKind? banner}) =>
    _copy(s, replaceTrial: true, trialInfo: info, trialBanner: banner);

/// 서버 `api/src/accounts/stores/naver-fill.ts`의 `removeFilledOnEdit`과 같은 규칙이다(그쪽을 바꾸면 여기도 맞출 것).
/// 요청에 담긴 칸이 가리키는 표시를 뺀다. 시·도·구·군·동네는 `region` 한 표시를 나눠 쓴다.
List<String> _withoutFilled(List<String> filled, StoreEdit edit) {
  final dropped = <String>{
    if (edit.name != null) 'name',
    if (edit.category != null) 'category',
    if (edit.industry != null) 'industry',
    if (edit.address != null) 'address',
    if (edit.neighborhood != null ||
        edit.regionSido != null ||
        edit.regionSigungu != null)
      'region',
  };
  return [
    for (final field in filled)
      if (!dropped.contains(field)) field,
  ];
}

/// 손으로 쓴 가짜 가게 저장소. 서버가 가진 가게를 흉내 내고 실패와 지연을 정한다.
class FakeStoreRepository implements StoreRepository {
  FakeStoreRepository({this.store});

  /// 서버에 있는 가게. null이면 아직 만들지 않은 사람.
  MyStore? store;

  /// true이면 [analyze]가 링크를 읽지 못한 빈 가게를 돌려준다.
  bool analysisFails = false;

  /// [analyze]가 함께 돌려줄 확인 카드(체험단 후기 글이 가게 후보를 가리킬 때). 기본은 없다.
  PlaceLinkCard? placeLinkCard;

  /// true이면 해당 호출이 [StoreFailure]를 던진다.
  bool failFetch = false;

  /// 설정하면 [fetchMine]이 이 Completer가 끝날 때까지 기다린다(불러오는 중 화면을 본다).
  Completer<void>? holdFetch;
  bool failAnalyze = false;
  bool failUpdate = false;
  bool failAdvance = false;

  /// 설정하면 [analyze]가 이 Completer가 끝날 때까지 기다린다(분석 중 상태 확인용).
  Completer<void>? holdAnalyze;

  int fetchCalls = 0;
  final analyzed = <List<SourceLink>>[];
  final edits = <StoreEdit>[];
  final manuals = <ManualStore>[];

  /// 이름(앞뒤 공백 뺀 값)별로 [findBranches]가 돌려줄 지점. 캔버스 F7의 견본이 기본이다.
  final branchesByName = <String, List<StoreBranch>>{'한그릇 라멘': sampleBranches};
  final branchLookups = <String>[];
  bool failManual = false;
  bool failBranches = false;

  /// [searchNaverPlaces]가 돌려줄 후보. 캔버스의 견본 두 곳이 기본이다.
  List<NaverPlace> naverPlaces = sampleNaverPlaces;

  /// 설정하면 [searchNaverPlaces]가 이 Completer가 끝날 때까지 기다린다(찾는 중 상태 확인용).
  Completer<void>? holdNaverSearch;

  /// true이면 [searchNaverPlaces]가 [naverSearchFailure]를 던진다.
  bool failNaverSearch = false;
  StoreFailure naverSearchFailure = const StoreFailure();

  /// 설정하면 [createFromNaver]가 이 Completer가 끝날 때까지 기다린다(만드는 중 상태 확인용).
  Completer<void>? holdCreateFromNaver;

  /// 설정하면 [createFromNaver]가 이 실패를 던진다(`StoreFailure(isPlaceTaken: true)`,
  /// `StoreFailure(isNotFound: true)`, `StoreFailure()` 등).
  StoreFailure? createFromNaverFailure;

  /// 찾기·만들기 호출 기록.
  final naverSearches = <({String name, String? area})>[];
  final naverCreates = <({String name, String? area, String placeKey})>[];
  final advanced = <StoreOnboardingStep>[];
  final terms = <OfferTerms>[];
  int publishCalls = 0;

  @override
  Future<MyStore?> fetchMine() async {
    fetchCalls++;
    await holdFetch?.future;
    if (failFetch) throw const StoreFailure();
    return store;
  }

  @override
  Future<({MyStore store, bool analysisFailed, PlaceLinkCard? placeLinkCard})>
  analyze(List<SourceLink> links) async {
    analyzed.add(links);
    final hold = holdAnalyze;
    if (hold != null) await hold.future;
    if (failAnalyze) throw const StoreFailure();
    final made = analysisFails
        ? emptyStore(links: links)
        : sampleStore(
            sourceLinks: [
              for (final link in links)
                SourceLink(
                  kind: link.kind,
                  url: link.url,
                  summary: '${link.kind.serviceName} 찾음',
                ),
            ],
          );
    store = made;
    return (
      store: made,
      analysisFailed: analysisFails,
      placeLinkCard: analysisFails ? null : placeLinkCard,
    );
  }

  @override
  Future<MyStore> createManually(ManualStore input) async {
    manuals.add(input);
    if (failManual) throw const StoreFailure();
    final branch = input.branch;
    return store = MyStore(
      id: 'store-1',
      status: StoreStatus.draft,
      onboardingStep: StoreOnboardingStep.page,
      industry: IndustryCategory.foodCafe,
      name: input.name,
      neighborhood: branch?.neighborhood,
      regionSido: branch?.regionSido,
      regionSigungu: branch?.regionSigungu,
      signatureMenu: input.signatureMenu,
      slug: 'store-slug',
      publicUrl: 'cora.page/l/store-slug',
      sourceLinks: store?.sourceLinks ?? const [],
    );
  }

  @override
  Future<List<StoreBranch>> findBranches(String name) async {
    branchLookups.add(name);
    if (failBranches) throw const StoreFailure();
    return branchesByName[name] ?? const [];
  }

  @override
  Future<List<NaverPlace>> searchNaverPlaces(
    String name, {
    String? area,
  }) async {
    naverSearches.add((name: name, area: area));
    final hold = holdNaverSearch;
    if (hold != null) await hold.future;
    if (failNaverSearch) throw naverSearchFailure;
    return naverPlaces;
  }

  /// 서버가 고른 후보로 등록 중인 가게를 만든 것을 흉내 낸다(이름·업종·주소·지역을 후보에서 채우고
  /// 네이버로 채운 칸에 표시한다). 후보에 없는 키면 404처럼 [StoreFailure.isNotFound]다.
  @override
  Future<MyStore> createFromNaver({
    required String name,
    String? area,
    required String placeKey,
  }) async {
    naverCreates.add((name: name, area: area, placeKey: placeKey));
    final hold = holdCreateFromNaver;
    if (hold != null) await hold.future;
    final failure = createFromNaverFailure;
    if (failure != null) throw failure;
    final place = naverPlaces.where((p) => p.placeKey == placeKey).firstOrNull;
    if (place == null) throw const StoreFailure(isNotFound: true);
    return store = MyStore(
      id: 'store-1',
      status: StoreStatus.draft,
      onboardingStep: StoreOnboardingStep.page,
      industry: IndustryCategory.foodCafe,
      name: place.name,
      category: place.category,
      neighborhood: place.neighborhood,
      regionSido: place.regionSido,
      regionSigungu: place.regionSigungu,
      address: place.address,
      naverFilledFields: const [
        'name',
        'category',
        'industry',
        'address',
        'region',
      ],
      // 서버(`api/src/accounts/stores/stores.service.ts`의 `createFromNaver`와 `saveNaverDraft`)처럼 등록 중 가게를
      // 덮으면서 공식 검색이 주지 않는 사진·메뉴·영업시간·소개를 비운다.
      coverPhotoUrl: null,
      signatureMenu: null,
      hours: null,
      intro: null,
      slug: 'store-slug',
      publicUrl: 'cora.page/l/store-slug',
      // 서버는 이전 출처 링크를 지우고 네이버 지도 검색 링크 하나만 고정 요약과 함께 저장한다
      // (`api/src/core/integrations/place-search/naver-place.mapper.ts`의 `mapLinkOf`: 동네 + 이름).
      sourceLinks: [
        SourceLink(
          kind: SourceLinkKind.naverMap,
          url:
              'https://map.naver.com/p/search/${Uri.encodeComponent([if (place.neighborhood != null) place.neighborhood!, place.name].join(' '))}',
          summary: naverFoundSummary,
        ),
      ],
    );
  }

  @override
  Future<MyStore> update(StoreEdit edit) async {
    edits.add(edit);
    if (failUpdate) throw const StoreFailure();
    return store = _copy(
      store!,
      // 서버처럼 보낸 칸의 "네이버" 표시를 뺀다(같은 값으로 다시 저장해도 뺀다).
      naverFilledFields: _withoutFilled(store!.naverFilledFields, edit),
      industry: edit.industry,
      name: edit.name,
      category: edit.category,
      neighborhood: edit.neighborhood,
      regionSido: edit.regionSido,
      regionSigungu: edit.regionSigungu,
      address: edit.address,
      signatureMenu: edit.signatureMenu,
      hours: edit.hours,
      seats: edit.seats,
      bestShootingTime: edit.bestShootingTime,
      intro: edit.intro,
      tags: edit.tags,
      customerPhrases: edit.customerPhrases,
      recruitLine: edit.recruitLine,
      reservationRequired: edit.reservationRequired,
    );
  }

  @override
  Future<MyStore> advance(StoreOnboardingStep step) async {
    advanced.add(step);
    if (failAdvance) throw const StoreFailure();
    final s = store!;
    return store = _copy(
      s,
      step: step.index > s.onboardingStep.index ? step : s.onboardingStep,
    );
  }

  @override
  Future<MyStore> setDefaultTerms(OfferTerms input) async {
    terms.add(input);
    return store!;
  }

  @override
  Future<MyStore> publish() async {
    publishCalls++;
    return store!;
  }
}
