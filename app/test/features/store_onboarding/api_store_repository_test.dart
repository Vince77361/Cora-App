import 'dart:convert';

import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/place_links/domain/place_link_card.dart';
import 'package:cora/features/store_onboarding/data/api_content_draft_repository.dart';
import 'package:cora/features/store_onboarding/data/api_store_repository.dart';
import 'package:cora/features/store_onboarding/domain/content_draft.dart';
import 'package:cora/features/store_onboarding/domain/content_draft_repository.dart';
import 'package:cora/features/store_onboarding/domain/my_store.dart';
import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:cora/features/store_onboarding/domain/source_link.dart';
import 'package:cora/features/store_onboarding/domain/store_repository.dart';
import 'package:cora_api/api.dart' as api;
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';

String _storeJson({
  String status = 'DRAFT',
  String step = 'PAGE',
  String? address,
  List<String> naverFilledFields = const [],
  bool reservationRequired = false,
}) => jsonEncode({
  'id': 'store-1',
  'status': status,
  'onboardingStep': step,
  'name': '한그릇 라멘',
  'category': '라멘집',
  'industry': 'BEAUTY',
  'neighborhood': '성수동',
  'regionSido': '서울특별시',
  'regionSigungu': '성동구',
  'address': address,
  'naverFilledFields': naverFilledFields,
  'coverPhotoUrl': 'https://example.test/cover.jpg',
  'signatureMenu': null,
  'hours': '11:30 – 21:00',
  'seats': null,
  'bestShootingTime': null,
  'intro': '소개',
  'slug': 'hangeureut-ramen',
  'publicUrl': 'cora.page/l/hangeureut-ramen',
  'tags': ['진한국물'],
  'customerPhrases': ['국물이 진해요'],
  'recruitLine': null,
  'reservationRequired': reservationRequired,
  'trialInfo': null,
  'trialBanner': null,
  'defaultTerms': {
    'format': 'CARD_NEWS',
    'pieces': 1,
    'voucherName': '식사권',
    'voucherValue': 40000,
    'voucherPeople': 2,
    'fixedCash': 0,
    'viewRatePerThousand': 10000,
    'perViewCap': 100000,
    'usageRights': 'STORE_REPOST_3M',
    'maxCashBurden': 100000,
    'settlementMethod': 'PER_VIEW',
  },
  'sourceLinks': [
    {'kind': 'NAVER_MAP', 'url': 'https://naver.me/abc', 'summary': '찾음'},
    {'kind': 'INSTAGRAM', 'url': 'https://instagram.com/a', 'summary': null},
  ],
});

ApiStoreRepository _stores(FakeHttpClient fake) => ApiStoreRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

ApiContentDraftRepository _drafts(FakeHttpClient fake) =>
    ApiContentDraftRepository(
      api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
    );

Map<String, dynamic> _bodyOf(http.BaseRequest r) =>
    jsonDecode((r as http.Request).body) as Map<String, dynamic>;

const _notFound =
    '{"error":{"code":"NOT_FOUND","message":"가게를 먼저 만들어 주세요.","details":null}}';

void main() {
  group('ApiStoreRepository', () {
    test('fetchMine maps every field of the store', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      final store = (await _stores(fake).fetchMine())!;

      expect(fake.requests.single.url.path, '/stores/me');
      expect(store.status, StoreStatus.draft);
      expect(store.onboardingStep, StoreOnboardingStep.page);
      expect(store.industry, IndustryCategory.beauty);
      expect(store.name, '한그릇 라멘');
      expect(store.regionText, '서울특별시 성동구');
      expect(store.signatureMenu, isNull);
      expect(
        store.defaultTerms,
        const OfferTerms(
          format: ContentFormat.cardNews,
          reward: Reward(
            voucher: Voucher(name: '식사권', value: 40000, people: 2),
            viewPay: ViewPay(ratePerThousand: 10000, cap: 100000),
          ),
        ),
      );
      expect(store.sourceLinks, const [
        SourceLink(
          kind: SourceLinkKind.naverMap,
          url: 'https://naver.me/abc',
          summary: '찾음',
        ),
        SourceLink(
          kind: SourceLinkKind.instagram,
          url: 'https://instagram.com/a',
        ),
      ]);
      expect(store.wasAutoFilled, isTrue);
      expect(store.slug, 'hangeureut-ramen');
      expect(store.publicUrl, 'cora.page/l/hangeureut-ramen');
      expect(store.tags, ['진한국물']);
      expect(store.customerPhrases, ['국물이 진해요']);
      expect(store.recruitLine, isNull);
    });

    test('fetchMine is null when the user has no store yet (404)', () async {
      final fake = FakeHttpClient()
        ..statusCode = 404
        ..body = _notFound;

      expect(await _stores(fake).fetchMine(), isNull);
    });

    test('fetchMine throws a StoreFailure on a server error', () async {
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body = '{"error":{"code":"INTERNAL","message":"x"}}';

      await expectLater(
        _stores(fake).fetchMine(),
        throwsA(isA<StoreFailure>()),
      );
    });

    test(
      'a failed read logs only its kind, status and code, never the body',
      () async {
        final logs = <String>[];
        final original = debugPrint;
        debugPrint = (message, {wrapWidth}) => logs.add(message ?? '');
        addTearDown(() => debugPrint = original);
        final fake = FakeHttpClient()
          ..statusCode = 500
          ..body =
              '{"error":{"code":"INTERNAL","message":"secret detail","details":null}}';

        await expectLater(
          _stores(fake).fetchMine(),
          throwsA(isA<StoreFailure>()),
        );

        final line = logs.singleWhere((l) => l.startsWith('[store]'));
        expect(line, contains('ApiException'));
        expect(line, contains('상태=500'));
        expect(line, contains('코드=INTERNAL'));
        expect(line, isNot(contains('secret detail')));
      },
    );

    test('analyze sends the links and maps the result', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'store': jsonDecode(_storeJson()),
          'analysisFailed': true,
          'placeLinkCard': null,
        });

      final result = await _stores(fake).analyze(const [
        SourceLink(
          kind: SourceLinkKind.catchtable,
          url: 'https://app.catchtable.co.kr/x',
        ),
      ]);

      expect(result.analysisFailed, isTrue);
      expect(result.placeLinkCard, isNull);
      final request = fake.requests.single;
      expect(request.method, 'POST');
      expect(request.url.path, '/stores/me/analyze');
      expect(_bodyOf(request), {
        'links': [
          {'kind': 'CATCHTABLE', 'url': 'https://app.catchtable.co.kr/x'},
        ],
      });
    });

    test('analyze maps the confirm card the server returns', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'store': jsonDecode(_storeJson()),
          'analysisFailed': false,
          'placeLinkCard': {
            'id': 'link-1',
            'status': 'PENDING',
            'refName': '하루카페',
            'refAddress': null,
            'postUrl': 'https://blog.naver.com/coratest/place-confirm1',
            'storeName': '한그릇 라멘',
          },
        });

      final result = await _stores(fake).analyze(const [
        SourceLink(
          kind: SourceLinkKind.reviewPost,
          url: 'https://blog.naver.com/coratest/place-confirm1',
        ),
      ]);

      final card = result.placeLinkCard!;
      expect(card.id, 'link-1');
      expect(card.status, PlaceLinkStatus.pending);
      expect(card.refName, '하루카페');
      expect(card.refAddress, isNull);
      expect(card.storeName, '한그릇 라멘');
    });

    test('analyze sends a review post link as REVIEW_POST', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'store': jsonDecode(_storeJson()),
          'analysisFailed': false,
          'placeLinkCard': null,
        });

      await _stores(fake).analyze(const [
        SourceLink(
          kind: SourceLinkKind.reviewPost,
          url: 'https://blog.naver.com/shop/1',
        ),
      ]);

      expect(_bodyOf(fake.requests.single), {
        'links': [
          {'kind': 'REVIEW_POST', 'url': 'https://blog.naver.com/shop/1'},
        ],
      });
    });

    test('findBranches asks by name and maps the branches', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode([
          {
            'label': '성수점',
            'address': '서울 성동구 성수이로 100',
            'neighborhood': '성수동2가',
            'regionSido': '서울특별시',
            'regionSigungu': '성동구',
          },
        ]);

      final branches = await _stores(fake).findBranches('한그릇 라멘');

      final request = fake.requests.single;
      expect(request.method, 'GET');
      expect(request.url.path, '/stores/me/branches');
      expect(request.url.queryParameters['name'], '한그릇 라멘');
      expect(branches.single.label, '성수점');
      expect(branches.single.shownPlace, '성수동2가');
      expect(branches.single.regionSigungu, '성동구');
    });

    test('maps a search response to NaverPlace', () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode([
          {
            'placeKey': 'a' * 32,
            'name': '한그릇 라멘',
            'category': '라멘',
            'address': '서울 성동구 성수이로 100',
            'neighborhood': '성수동2가',
            'regionSido': '서울특별시',
            'regionSigungu': '성동구',
            'branchLabel': '성수점',
          },
          {
            'placeKey': 'b' * 32,
            'name': '한그릇 라멘',
            'category': null,
            'address': '서울 마포구 양화로 45',
            'neighborhood': null,
            'regionSido': null,
            'regionSigungu': null,
            'branchLabel': null,
          },
        ]);

      final places = await _stores(
        fake,
      ).searchNaverPlaces('한그릇 라멘', area: '성수동');

      final request = fake.requests.single;
      expect(request.method, 'GET');
      expect(request.url.path, '/stores/me/naver-search');
      expect(request.url.queryParameters, {'name': '한그릇 라멘', 'area': '성수동'});
      expect(places, hasLength(2));
      expect(
        places.first,
        NaverPlace(
          placeKey: 'a' * 32,
          name: '한그릇 라멘',
          category: '라멘',
          address: '서울 성동구 성수이로 100',
          neighborhood: '성수동2가',
          regionSido: '서울특별시',
          regionSigungu: '성동구',
          branchLabel: '성수점',
        ),
      );
      expect(places.last.category, isNull);
      expect(places.last.branchLabel, isNull);
    });

    test('searchNaverPlaces leaves the area out when none is given', () async {
      final fake = FakeHttpClient()..body = '[]';

      final places = await _stores(fake).searchNaverPlaces('한그릇 라멘');

      expect(places, isEmpty);
      expect(fake.requests.single.url.queryParameters, {'name': '한그릇 라멘'});
    });

    test(
      'searchNaverPlaces throws a rate-limited StoreFailure on 429',
      () async {
        final fake = FakeHttpClient()
          ..statusCode = 429
          ..body = '{"error":{"code":"RATE_LIMITED","message":"x"}}';

        await expectLater(
          _stores(fake).searchNaverPlaces('한그릇 라멘'),
          throwsA(
            isA<StoreFailure>().having((e) => e.isRateLimited, 'rate', true),
          ),
        );
      },
    );

    test('createFromNaver posts the name, area and place key', () async {
      final fake = FakeHttpClient()
        ..body = _storeJson(
          address: '서울 성동구 성수이로 100',
          naverFilledFields: ['name', 'address'],
        );

      final store = await _stores(
        fake,
      ).createFromNaver(name: '한그릇 라멘', area: '성수동', placeKey: 'a' * 32);

      final request = fake.requests.single;
      expect(request.method, 'POST');
      expect(request.url.path, '/stores/me/from-naver');
      expect(_bodyOf(request), {
        'name': '한그릇 라멘',
        'area': '성수동',
        'placeKey': 'a' * 32,
      });
      expect(store.name, '한그릇 라멘');
    });

    test('createFromNaver sends the area as null when none is given', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).createFromNaver(name: '한그릇 라멘', placeKey: 'a' * 32);

      // 생성된 클라이언트가 `area`를 빼지 않고 명시적 null로 보낸다. 서버 DTO는 `@IsOptional()`이라
      // null을 받아들인다(`create-from-naver.dto.ts`). 이 모양이 바뀌면 서버와 다시 맞춰 봐야 한다.
      final body = _bodyOf(fake.requests.single);
      expect(body, {'name': '한그릇 라멘', 'area': null, 'placeKey': 'a' * 32});
    });

    test('maps address and naverFilledFields into MyStore', () async {
      final fake = FakeHttpClient()
        ..body = _storeJson(
          address: '서울 성동구 성수이로 100',
          naverFilledFields: ['name', 'category', 'address'],
        );

      final store = (await _stores(fake).fetchMine())!;

      expect(store.address, '서울 성동구 성수이로 100');
      expect(store.naverFilledFields, ['name', 'category', 'address']);
    });

    test(
      'a store without a naver lookup has no address and no filled fields',
      () async {
        final fake = FakeHttpClient()..body = _storeJson();

        final store = (await _stores(fake).fetchMine())!;

        expect(store.address, isNull);
        expect(store.naverFilledFields, isEmpty);
      },
    );

    test(
      'throws StoreFailure with isPlaceTaken for a PLACE_TAKEN conflict',
      () async {
        final fake = FakeHttpClient()
          ..statusCode = 409
          ..body =
              '{"error":{"code":"CONFLICT","message":"x","details":{"reason":"PLACE_TAKEN"}}}';

        await expectLater(
          _stores(fake).createFromNaver(name: '한그릇 라멘', placeKey: 'a' * 32),
          throwsA(
            isA<StoreFailure>()
                .having((e) => e.isPlaceTaken, 'placeTaken', true)
                .having((e) => e.isNotFound, 'notFound', false),
          ),
        );
      },
    );

    test('a 409 without the PLACE_TAKEN reason is a plain conflict', () async {
      final fake = FakeHttpClient()
        ..statusCode = 409
        ..body = '{"error":{"code":"CONFLICT","message":"x","details":null}}';

      await expectLater(
        _stores(fake).createFromNaver(name: '한그릇 라멘', placeKey: 'a' * 32),
        throwsA(
          isA<StoreFailure>()
              .having((e) => e.isConflict, 'conflict', true)
              .having((e) => e.isPlaceTaken, 'placeTaken', false),
        ),
      );
    });

    test('throws StoreFailure with isNotFound when the key is gone', () async {
      final fake = FakeHttpClient()
        ..statusCode = 404
        ..body = _notFound;

      await expectLater(
        _stores(fake).createFromNaver(name: '한그릇 라멘', placeKey: 'a' * 32),
        throwsA(
          isA<StoreFailure>()
              .having((e) => e.isNotFound, 'notFound', true)
              .having((e) => e.isPlaceTaken, 'placeTaken', false),
        ),
      );
    });

    test('update sends an empty address so the server clears it', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).update(const StoreEdit(address: ''));

      // null은 빼고 빈 글자는 보낸다(서버 `blankToNull`이 지운다).
      expect(_bodyOf(fake.requests.single), {'address': ''});
    });

    test('update leaves the address out when it is null', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).update(const StoreEdit(name: '한그릇 라멘'));

      expect(_bodyOf(fake.requests.single), {'name': '한그릇 라멘'});
    });

    test('update sends the address when given', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).update(const StoreEdit(address: '서울 성동구 성수이로 100'));

      expect(_bodyOf(fake.requests.single), {'address': '서울 성동구 성수이로 100'});
    });

    test(
      'createManually posts the name, branch, menu and photo path',
      () async {
        final fake = FakeHttpClient()..body = _storeJson();

        final store = await _stores(fake).createManually(
          const ManualStore(
            name: '한그릇 라멘',
            signatureMenu: '돈코츠 라멘 11,000원',
            coverPhotoPath: 'stores/a.jpg',
            branch: StoreBranch(
              label: '성수점',
              address: '서울 성동구 성수이로 100',
              neighborhood: '성수동2가',
              regionSido: '서울특별시',
              regionSigungu: '성동구',
            ),
          ),
        );

        final request = fake.requests.single;
        expect(request.method, 'POST');
        expect(request.url.path, '/stores/me/manual');
        expect(_bodyOf(request), {
          'name': '한그릇 라멘',
          'signatureMenu': '돈코츠 라멘 11,000원',
          'coverPhotoPath': 'stores/a.jpg',
          'branch': {
            'label': '성수점',
            'neighborhood': '성수동2가',
            'regionSido': '서울특별시',
            'regionSigungu': '성동구',
          },
        });
        expect(store.name, '한그릇 라멘');
      },
    );

    test('fetchMine reads whether the store needs a reservation', () async {
      final off = FakeHttpClient()..body = _storeJson();
      final on = FakeHttpClient()..body = _storeJson(reservationRequired: true);

      expect((await _stores(off).fetchMine())!.reservationRequired, isFalse);
      expect((await _stores(on).fetchMine())!.reservationRequired, isTrue);
    });

    test('update sends the reservation switch only when given', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).update(const StoreEdit(reservationRequired: true));
      await _stores(fake).update(const StoreEdit(reservationRequired: false));
      await _stores(fake).update(const StoreEdit(hours: '11:00'));

      expect(_bodyOf(fake.requests[0]), {'reservationRequired': true});
      expect(_bodyOf(fake.requests[1]), {'reservationRequired': false});
      expect(_bodyOf(fake.requests[2]), {'hours': '11:00'});
    });

    test(
      'update sends the tags, phrases and recruit line when given',
      () async {
        final fake = FakeHttpClient()..body = _storeJson();

        await _stores(fake).update(
          const StoreEdit(
            tags: ['진한국물'],
            customerPhrases: [],
            recruitLine: '조용한 오후에 찍어 주세요',
          ),
        );

        expect(_bodyOf(fake.requests.single), {
          'tags': ['진한국물'],
          'customerPhrases': <String>[],
          'recruitLine': '조용한 오후에 찍어 주세요',
        });
      },
    );

    test('update sends only the fields that have a value (no nulls)', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).update(
        const StoreEdit(
          name: '두그릇 라멘',
          seats: '',
          industry: IndustryCategory.fashion,
          regionSido: '부산광역시',
        ),
      );

      final request = fake.requests.single;
      expect(request.method, 'PATCH');
      expect(request.url.path, '/stores/me');
      expect(_bodyOf(request), {
        'name': '두그릇 라멘',
        'seats': '',
        'industry': 'FASHION',
        'regionSido': '부산광역시',
      });
    });

    test('update can send only a cover photo path', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(
        fake,
      ).update(const StoreEdit(coverPhotoPath: 'stores/u/a.jpg'));

      expect(_bodyOf(fake.requests.single), {
        'coverPhotoPath': 'stores/u/a.jpg',
      });
    });

    test('advance sends the step', () async {
      final fake = FakeHttpClient()..body = _storeJson(step: 'DRAFTS');

      final store = await _stores(fake).advance(StoreOnboardingStep.drafts);

      expect(store.onboardingStep, StoreOnboardingStep.drafts);
      expect(fake.requests.single.url.path, '/stores/me/onboarding-step');
      expect(_bodyOf(fake.requests.single), {'step': 'DRAFTS'});
    });

    test('a 409 becomes a StoreFailure flagged as a conflict', () async {
      final fake = FakeHttpClient()
        ..statusCode = 409
        ..body = '{"error":{"code":"CONFLICT","message":"x"}}';

      await expectLater(
        _stores(fake).publish(),
        throwsA(
          isA<StoreFailure>().having((e) => e.isConflict, 'conflict', true),
        ),
      );
    });

    test('setDefaultTerms sends the chosen terms', () async {
      final fake = FakeHttpClient()..body = _storeJson();

      await _stores(fake).setDefaultTerms(
        const OfferTerms(
          format: ContentFormat.reels,
          reward: Reward(
            voucher: Voucher(name: '식사권', value: 40000, people: 2),
            fixedCash: 30000,
          ),
          usageRights: UsageRights.storeRepost6m,
        ),
      );

      final body = _bodyOf(fake.requests.single);
      expect(body['format'], 'REELS');
      expect(body['usageRights'], 'STORE_REPOST_6M');
      // 보상은 세 요소로 보낸다: 식사권과 고정 현금만 고르면 조회수 수당은 없다.
      final reward = body['reward'] as Map<String, dynamic>;
      expect(reward['voucher'], {'name': '식사권', 'value': 40000, 'people': 2});
      expect(reward['fixedCash'], 30000);
      expect(reward['perView'], isNull);
    });
  });

  group('ApiContentDraftRepository', () {
    const draftJson = {
      'kind': 'REELS_SCRIPT',
      'bodyLabel': '촬영 순서',
      'body': '본문',
      'scenes': [
        {'label': '장면 1', 'text': '김이 오르는\n첫 숟가락', 'usesPhoto': true},
      ],
      'regenerationsLeftToday': 7,
    };

    test('fetchMine maps the drafts', () async {
      final fake = FakeHttpClient()..body = jsonEncode([draftJson]);

      final drafts = await _drafts(fake).fetchMine();

      expect(fake.requests.single.url.path, '/stores/me/content-drafts');
      expect(drafts.single.kind, ContentDraftKind.reelsScript);
      expect(drafts.single.scenes.single.usesPhoto, isTrue);
      expect(drafts.single.regenerationsLeftToday, 7);
    });

    test('regenerate posts the kind and maps a 429 to the limit', () async {
      final fake = FakeHttpClient()..body = jsonEncode(draftJson);
      final fresh = await _drafts(
        fake,
      ).regenerate(ContentDraftKind.reelsScript);
      expect(fresh.bodyLabel, '촬영 순서');
      expect(fake.requests.single.method, 'POST');
      expect(fake.requests.single.url.path, contains('REELS_SCRIPT'));

      final limited = FakeHttpClient()
        ..statusCode = 429
        ..body =
            '{"error":{"code":"RATE_LIMITED","message":"오늘은 더 만들 수 없어요."}}';
      await expectLater(
        _drafts(limited).regenerate(ContentDraftKind.blog),
        throwsA(isA<DraftRegenerationLimit>()),
      );
    });

    test('other failures become a ContentDraftFailure', () async {
      final fake = FakeHttpClient()
        ..statusCode = 500
        ..body = '{"error":{"code":"INTERNAL","message":"x"}}';

      await expectLater(
        _drafts(fake).fetchMine(),
        throwsA(isA<ContentDraftFailure>()),
      );
    });
  });
}
