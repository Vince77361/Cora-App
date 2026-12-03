import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';

import '../../../core/network/api_error.dart';
import '../../offer_terms/data/offer_terms_from_wire.dart';
import '../../offer_terms/domain/offer_terms.dart';
import '../../place_links/data/place_link_card_from_wire.dart';
import '../../place_links/domain/place_link_card.dart';
import '../../trial_compare/domain/trial_info.dart';
import '../domain/my_store.dart';
import '../domain/naver_place.dart';
import '../domain/source_link.dart';
import '../domain/store_repository.dart';

/// 서버가 409의 `details.reason`에 담는 표지: 고른 장소를 다른 계정이 이미 공개했다.
const _placeTakenReason = 'PLACE_TAKEN';

/// 생성된 API 클라이언트(`cora_api`)로 내 가게를 주고받는다. 생성된 타입은 여기서 도메인 타입으로
/// 바꾸고, 이 파일 밖으로 내보내지 않는다.
class ApiStoreRepository implements StoreRepository {
  ApiStoreRepository(api.ApiClient client) : _stores = api.StoresApi(client);

  final api.StoresApi _stores;

  @override
  Future<MyStore?> fetchMine() async {
    try {
      final model = await _stores.getMyStore();
      return model == null ? null : _toStore(model);
    } catch (error) {
      // 가게를 아직 만들지 않은 사람은 404다. 오류가 아니라 "없음"이다.
      if (ApiError.from(error).isNotFound) return null;
      throw _failure(error);
    }
  }

  @override
  Future<({MyStore store, bool analysisFailed, PlaceLinkCard? placeLinkCard})>
  analyze(List<SourceLink> links) => _guard(() async {
    final result = await _stores.analyzeMyStoreLinks(
      api.AnalyzeLinksDto(
        links: [
          for (final link in links)
            api.SourceLinkInputDto(
              kind: _linkKindToWire(link.kind),
              url: link.url,
            ),
        ],
      ),
    );
    if (result == null) throw const StoreFailure();
    return (
      store: _toStore(result.store),
      analysisFailed: result.analysisFailed,
      placeLinkCard: result.placeLinkCard == null
          ? null
          : placeLinkCardFromWire(result.placeLinkCard!),
    );
  });

  @override
  Future<MyStore> createManually(ManualStore store) => _guardStore(() {
    final branch = store.branch;
    return _stores.createMyStoreManually(
      api.ManualStoreDto(
        name: store.name,
        signatureMenu: store.signatureMenu,
        coverPhotoPath: store.coverPhotoPath,
        branch: branch == null
            ? null
            : api.ManualBranchDto(
                label: branch.label,
                neighborhood: branch.neighborhood,
                regionSido: branch.regionSido,
                regionSigungu: branch.regionSigungu,
              ),
      ),
    );
  });

  @override
  Future<List<StoreBranch>> findBranches(String name) => _guard(() async {
    final branches = await _stores.findMyStoreBranches(name);
    return [
      for (final b in branches ?? const <api.StoreBranchModel>[])
        StoreBranch(
          label: b.label,
          address: b.address,
          neighborhood: b.neighborhood,
          regionSido: b.regionSido,
          regionSigungu: b.regionSigungu,
        ),
    ];
  });

  @override
  Future<List<NaverPlace>> searchNaverPlaces(String name, {String? area}) =>
      _guard(() async {
        final places = await _stores.searchNaverPlaces(name, area: area);
        return [
          for (final p in places ?? const <api.NaverPlaceCandidateModel>[])
            NaverPlace(
              placeKey: p.placeKey,
              name: p.name,
              category: p.category,
              address: p.address,
              neighborhood: p.neighborhood,
              regionSido: p.regionSido,
              regionSigungu: p.regionSigungu,
              branchLabel: p.branchLabel,
            ),
        ];
      });

  @override
  Future<MyStore> createFromNaver({
    required String name,
    String? area,
    required String placeKey,
  }) => _guardStore(
    () => _stores.createMyStoreFromNaver(
      api.CreateFromNaverDto(name: name, area: area, placeKey: placeKey),
    ),
  );

  @override
  Future<MyStore> update(StoreEdit edit) =>
      _guardStore(() => _stores.updateMyStore(_PartialUpdate(edit)));

  @override
  Future<MyStore> advance(StoreOnboardingStep step) => _guardStore(
    () => _stores.advanceMyStoreOnboarding(
      api.AdvanceOnboardingDto(
        step: switch (step) {
          StoreOnboardingStep.drafts => api.AdvanceOnboardingStep.DRAFTS,
          StoreOnboardingStep.terms => api.AdvanceOnboardingStep.TERMS,
          // 서버가 앱에서 받는 단계는 이 둘뿐이다(PAGE는 분석이, DONE은 공개가 정한다).
          _ => throw ArgumentError.value(step, 'step', '앱이 올릴 수 없는 단계'),
        },
      ),
    ),
  );

  @override
  Future<MyStore> setDefaultTerms(OfferTerms terms) => _guardStore(
    () => _stores.setMyStoreDefaultTerms(
      api.SetDefaultTermsDto(
        format: formatToWire(terms.format),
        reward: rewardToWire(terms.reward),
        usageRights: usageRightsToWire(terms.usageRights),
      ),
    ),
  );

  @override
  Future<MyStore> publish() => _guardStore(_stores.publishMyStore);

  Future<MyStore> _guardStore(Future<api.MyStoreModel?> Function() call) =>
      _guard(() async {
        final model = await call();
        if (model == null) throw const StoreFailure();
        return _toStore(model);
      });

  /// 어떤 실패든 [StoreFailure] 하나로 모은다. 서버 오류 본문과 예외 메시지는 버린다.
  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on StoreFailure {
      rethrow;
    } on ArgumentError {
      rethrow;
    } catch (error) {
      throw _failure(error);
    }
  }

  StoreFailure _failure(Object error) {
    final parsed = ApiError.from(error);
    // 사용자에게는 같은 실패지만 원인을 알 수 있게 종류와 상태 코드만 남긴다(응답 본문과 문구는
    // 남기지 않는다).
    if (kDebugMode) {
      debugPrint(
        '[store] 읽기 실패: 종류=${error.runtimeType} '
        '상태=${parsed.status} 코드=${parsed.code}',
      );
    }
    return StoreFailure(
      isConflict: parsed.isConflict,
      isRateLimited: parsed.isRateLimited,
      isNotFound: parsed.isNotFound,
      isPlaceTaken: parsed.isConflict && parsed.reason == _placeTakenReason,
    );
  }
}

/// 서버의 `PATCH /stores/me`는 빠진 항목은 그대로 두지만, 생성된 [api.UpdateStoreDto]는 비운 항목을
/// 명시적 `null`로 보낸다. 서버는 `null`을 값으로 보고 검증에서 거절하므로(`name: null` 등), 값이
/// 있는 항목만 담아 보내도록 `toJson`을 바꾼 것이다.
class _PartialUpdate extends api.UpdateStoreDto {
  _PartialUpdate(this._edit);

  final StoreEdit _edit;

  @override
  Map<String, dynamic> toJson() {
    final e = _edit;
    return {
      'name': ?e.name,
      'category': ?e.category,
      'industry': ?(e.industry == null ? null : _industryToWire(e.industry!)),
      'neighborhood': ?e.neighborhood,
      'regionSido': ?e.regionSido,
      'regionSigungu': ?e.regionSigungu,
      'address': ?e.address,
      'signatureMenu': ?e.signatureMenu,
      'hours': ?e.hours,
      'seats': ?e.seats,
      'bestShootingTime': ?e.bestShootingTime,
      'intro': ?e.intro,
      'coverPhotoPath': ?e.coverPhotoPath,
      'tags': ?e.tags,
      'customerPhrases': ?e.customerPhrases,
      'recruitLine': ?e.recruitLine,
      'reservationRequired': ?e.reservationRequired,
    };
  }
}

MyStore _toStore(api.MyStoreModel m) => MyStore(
  id: m.id,
  status: switch (m.status) {
    api.StoreStatus.PUBLISHED => StoreStatus.published,
    _ => StoreStatus.draft,
  },
  onboardingStep: switch (m.onboardingStep) {
    api.StoreOnboardingStep.DRAFTS => StoreOnboardingStep.drafts,
    api.StoreOnboardingStep.TERMS => StoreOnboardingStep.terms,
    api.StoreOnboardingStep.DONE => StoreOnboardingStep.done,
    _ => StoreOnboardingStep.page,
  },
  industry: _industryFromWire(m.industry),
  name: m.name,
  category: m.category,
  neighborhood: m.neighborhood,
  regionSido: m.regionSido,
  regionSigungu: m.regionSigungu,
  address: m.address,
  naverFilledFields: m.naverFilledFields,
  coverPhotoUrl: m.coverPhotoUrl,
  signatureMenu: m.signatureMenu,
  hours: m.hours,
  seats: m.seats,
  bestShootingTime: m.bestShootingTime,
  intro: m.intro,
  slug: m.slug,
  publicUrl: m.publicUrl,
  tags: m.tags,
  customerPhrases: m.customerPhrases,
  recruitLine: m.recruitLine,
  reservationRequired: m.reservationRequired,
  trialInfo: _toTrialInfo(m.trialInfo),
  trialBanner: switch (m.trialBanner) {
    api.TrialBanner.COMPARE => TrialBannerKind.compare,
    api.TrialBanner.HINT => TrialBannerKind.hint,
    _ => null,
  },
  defaultTerms: m.defaultTerms == null
      ? null
      : offerTermsFromWire(m.defaultTerms!),
  sourceLinks: [
    for (final link in m.sourceLinks)
      SourceLink(
        kind: _linkKindFromWire(link.kind),
        url: link.url,
        summary: link.summary,
      ),
  ],
);

api.SourceLinkKind _linkKindToWire(SourceLinkKind kind) => switch (kind) {
  SourceLinkKind.naverMap => api.SourceLinkKind.NAVER_MAP,
  SourceLinkKind.catchtable => api.SourceLinkKind.CATCHTABLE,
  SourceLinkKind.reviewPost => api.SourceLinkKind.REVIEW_POST,
  SourceLinkKind.instagram => api.SourceLinkKind.INSTAGRAM,
};

SourceLinkKind _linkKindFromWire(api.SourceLinkKind kind) => switch (kind) {
  api.SourceLinkKind.NAVER_MAP => SourceLinkKind.naverMap,
  api.SourceLinkKind.CATCHTABLE => SourceLinkKind.catchtable,
  api.SourceLinkKind.REVIEW_POST => SourceLinkKind.reviewPost,
  _ => SourceLinkKind.instagram,
};

const _industries = <IndustryCategory, api.IndustryCategory>{
  IndustryCategory.foodCafe: api.IndustryCategory.FOOD_CAFE,
  IndustryCategory.beauty: api.IndustryCategory.BEAUTY,
  IndustryCategory.fashion: api.IndustryCategory.FASHION,
  IndustryCategory.accessory: api.IndustryCategory.ACCESSORY,
  IndustryCategory.living: api.IndustryCategory.LIVING,
  IndustryCategory.grocery: api.IndustryCategory.GROCERY,
  IndustryCategory.digital: api.IndustryCategory.DIGITAL,
  IndustryCategory.health: api.IndustryCategory.HEALTH,
  IndustryCategory.other: api.IndustryCategory.OTHER,
  IndustryCategory.alcohol: api.IndustryCategory.ALCOHOL,
  IndustryCategory.gambling: api.IndustryCategory.GAMBLING,
  IndustryCategory.loan: api.IndustryCategory.LOAN,
  IndustryCategory.dietSupplement: api.IndustryCategory.DIET_SUPPLEMENT,
};

api.IndustryCategory _industryToWire(IndustryCategory c) => _industries[c]!;

IndustryCategory _industryFromWire(api.IndustryCategory c) =>
    _industries.entries.firstWhere((e) => e.value == c).key;

/// 서버의 체험단 계약 정보. 종료일은 날짜만 의미가 있다.
TrialInfo? _toTrialInfo(api.TrialInfoModel? m) {
  if (m == null) return null;
  final endsOn = parseTrialDate(m.endsOn);
  if (endsOn == null) return null;
  return TrialInfo(
    monthlyFee: m.monthlyFee.toInt(),
    endsOn: endsOn,
    postCount: m.postCount.toInt(),
  );
}
