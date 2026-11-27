import 'dart:convert';

import 'package:cora/core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import 'package:cora/features/discovery/data/api_discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_card.dart';
import 'package:cora/features/discovery/domain/discovery_repository.dart';
import 'package:cora/features/discovery/domain/discovery_target.dart';
import 'package:cora/features/discovery/domain/pass_reason.dart';
import 'package:cora/features/discovery/domain/reward_proposal.dart';
import 'package:cora/features/principles/domain/principles.dart' show FeeBand;
import 'package:cora_api/api.dart' as api;
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import '../../support/fake_http_client.dart';
import 'fake_discovery_repository.dart';

ApiDiscoveryRepository _repo(FakeHttpClient fake) => ApiDiscoveryRepository(
  api.ApiClient(basePath: 'http://127.0.0.1:3000')..client = fake,
);

const _creatorCard = {
  'creatorId': 'c1',
  'displayName': '서윤의 작은 취향',
  'feeBand': 'W300K',
  'headline': '출근 전 30초, 오늘의 손목 루틴',
  'instagramHandle': null,
  'photoUrl': 'https://x/y.jpg',
  // 서버는 대표 게시물을 항상 내려 준다(없으면 빈 목록).
  'posts': [
    {
      'id': 'p1',
      'position': 1,
      'source': 'GALLERY',
      'kind': 'PHOTO',
      'photoUrl': 'https://x/p1.jpg',
      'mediaUrl': 'https://x/p1.jpg',
      'caption': '한 줄 1',
      'instagramMediaId': null,
      'hidden': false,
    },
  ],
  'reasons': ['FIELD', 'TRIAL'],
  'tags': ['얼굴출연없음', '소품'],
  'theyLikedMe': true,
};

void main() {
  test('fetchCreatorCards maps cards and the total', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'day': '2026-11-16',
        'total': 3,
        'cards': [_creatorCard],
      });

    final result = await _repo(fake).fetchCreatorCards();

    expect(fake.requests.single.url.path, '/recommendations/creators');
    expect(result.total, 3);
    final card = result.cards.single;
    expect(card.creatorId, 'c1');
    expect(card.feeBand, FeeBand.w300k);
    expect(card.tags, ['얼굴출연없음', '소품']);
    expect(card.reasons, [MatchReason.field, MatchReason.trial]);
    expect(card.theyLikedMe, isTrue);
    expect(card.posts.single.photoUrl, 'https://x/p1.jpg');
    expect(card.posts.single.caption, '한 줄 1');
  });

  test(
    'fetchCampaignCards keeps the reward line and the other province',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'day': '2026-11-16',
          'total': 1,
          'cards': [
            {
              'kind': 'STORE',
              'headline': '진한 국물을 12시간 끓이는 작은 라멘집이에요.',
              'rewardLine': '식사권 + 조회수 수당',
              'otherSido': '부산광역시',
              'photoUrl': null,
              'reasons': [],
              'tags': ['소상공인', '팔로워무관'],
              'store': {
                'id': 's1',
                'name': '한그릇 라멘',
                'industry': 'FOOD_CAFE',
                'category': '라멘집',
                'neighborhood': '성수동',
                'regionSido': '부산광역시',
                'regionSigungu': '해운대구',
                'coverPhotoUrl': 'https://x/ramen.jpg',
                'defaultTerms': {
                  'format': 'REELS',
                  'pieces': 1,
                  'fixedCash': 0,
                  'maxCashBurden': 60000,
                  'settlementMethod': 'PER_VIEW',
                  'usageRights': 'STORE_REPOST_3M',
                  'viewRatePerThousand': 2000,
                  'perViewCap': 60000,
                  'voucherName': '식사권',
                  'voucherValue': 40000,
                  'voucherPeople': 2,
                },
              },
            },
          ],
        });

      final card = (await _repo(fake).fetchCampaignCards()).cards.single;

      expect(card.store.id, 's1');
      expect(card.rewardLine, '식사권 + 조회수 수당');
      expect(card.otherSido, '부산광역시');
      // 사진은 가게의 대표 사진이다.
      expect(card.photoUrl, 'https://x/ramen.jpg');
      expect(card.tags, ['소상공인', '팔로워무관']);
      expect(card.target, const DiscoveryTarget.store('s1'));
    },
  );

  test(
    'drops campaign cards from the server deck and counts only store cards',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'day': '2026-11-16',
          'total': 5,
          'cards': [
            serverCampaignCard('camp-1'),
            serverStoreCard('s1'),
            serverStoreCard('s2', name: '성수 베이커리'),
            serverCampaignCard('camp-2'),
            serverStoreCard('s3', name: '연남 비스트로'),
          ],
        });

      final result = await _repo(fake).fetchCampaignCards();

      expect(result.cards.length, 3);
      expect(result.total, 3);
      expect(result.cards.map((c) => c.target), const [
        DiscoveryTarget.store('s1'),
        DiscoveryTarget.store('s2'),
        DiscoveryTarget.store('s3'),
      ]);
    },
  );

  test('fetchPreviewCards maps the read-only cards', () async {
    final fake = FakeHttpClient()
      ..body = jsonEncode({
        'total': 1,
        'cards': [
          {
            'creatorId': 'c1',
            'displayName': '서윤',
            'feeBand': 'W500K_PLUS',
            'headline': null,
            'photoUrl': null,
            'tags': ['소품'],
          },
        ],
      });

    final cards = await _repo(fake).fetchPreviewCards();

    expect(fake.requests.single.url.path, '/recommendations/preview');
    expect(cards.single.feeBand, FeeBand.w500kPlus);
    expect(cards.single.headline, isNull);
  });

  test(
    'decide sends the target, the decision, the note and the proposal',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'decision': 'LIKE',
          'matched': true,
          'collaborationId': 'collab-1',
          'conversationId': 'room-1',
        });

      final result = await _repo(fake).decide(
        const DiscoveryTarget.creator('c1'),
        SwipeOutcome.like,
        note: '좋아요',
        proposal: const RewardProposal(
          fee: 300000,
          productProvided: true,
          performance: (ratePer1000: 2000, cap: 100000),
        ),
      );

      final request = fake.requests.single as http.Request;
      expect(request.method, 'PUT');
      expect(request.url.path, '/discovery/decisions');
      expect(jsonDecode(request.body), {
        'decision': 'LIKE',
        'note': '좋아요',
        'proposal': {
          'fee': 300000,
          'performance': {'cap': 100000, 'ratePer1000': 2000},
          'productProvided': true,
        },
        'targetId': 'c1',
        'targetKind': 'CREATOR',
      });
      expect(result.matched, isTrue);
      expect(result.collaborationId, 'collab-1');
    },
  );

  test('decide maps pass and hold and the campaign target', () async {
    for (final (outcome, wire) in [
      (SwipeOutcome.pass, 'PASS'),
      (SwipeOutcome.hold, 'HOLD'),
    ]) {
      final fake = FakeHttpClient()
        ..body = jsonEncode({
          'decision': wire,
          'matched': false,
          'collaborationId': null,
          'conversationId': null,
        });
      await _repo(
        fake,
      ).decide(const DiscoveryTarget.campaign('camp-1'), outcome);
      final body = jsonDecode((fake.requests.single as http.Request).body);
      expect(body['decision'], wire);
      expect(body['targetKind'], 'CAMPAIGN');
      // 비운 칸은 명시적 null이다. 서버가 보내지 않은 것으로 읽는다(2ed39d4).
      expect(body['proposal'], isNull);
      expect(body['note'], isNull);
    }
  });

  test('passing a store uses the store-pass path', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _repo(
      fake,
    ).decide(const DiscoveryTarget.store('s1'), SwipeOutcome.pass);

    expect(fake.requests.single.method, 'PUT');
    expect(fake.requests.single.url.path, '/discovery/store-passes/s1');
  });

  test('decide throws a failure on a server error', () async {
    final fake = FakeHttpClient()..statusCode = 500;

    await expectLater(
      _repo(
        fake,
      ).decide(const DiscoveryTarget.creator('c1'), SwipeOutcome.like),
      throwsA(isA<DiscoveryFailure>()),
    );
  });

  test('setPassReason sends the reason for the target', () async {
    final fake = FakeHttpClient()
      ..statusCode = 204
      ..body = '';

    await _repo(
      fake,
    ).setPassReason(const DiscoveryTarget.creator('c1'), PassReason.region);

    final request = fake.requests.single as http.Request;
    expect(request.url.path, '/discovery/decisions/pass-reason');
    expect(jsonDecode(request.body), {
      'reason': 'REGION',
      'targetId': 'c1',
      'targetKind': 'CREATOR',
    });
  });

  test(
    'undoLast returns the undone target, or null when the body is empty',
    () async {
      final fake = FakeHttpClient()
        ..body = jsonEncode({'targetId': 'c1', 'targetKind': 'CREATOR'});
      final undone = await _repo(fake).undoLast();
      expect(fake.requests.single.method, 'DELETE');
      expect(fake.requests.single.url.path, '/discovery/decisions/last');
      expect(undone, const DiscoveryTarget.creator('c1'));

      final empty = FakeHttpClient()..body = '';
      expect(await _repo(empty).undoLast(), isNull);
    },
  );

  test(
    'undoLast says nothing to undo for a matched card (409) and fails on a server error',
    () async {
      final matched = FakeHttpClient()
        ..statusCode = 409
        ..body = jsonEncode({
          'error': {
            'code': 'CONFLICT',
            'message': '서로 관심이 된 카드예요.',
            'details': null,
          },
        });
      expect(await _repo(matched).undoLast(), isNull);

      final broken = FakeHttpClient()..statusCode = 500;
      await expectLater(
        _repo(broken).undoLast(),
        throwsA(isA<DiscoveryFailure>()),
      );
    },
  );
}
