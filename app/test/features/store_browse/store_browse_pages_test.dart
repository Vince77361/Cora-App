import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/push/fake_push_messaging.dart';
import 'package:cora/core/push/push_providers.dart';
import 'package:cora/core/ui/cora_bottom_nav.dart';
import 'package:cora/features/offer_terms/domain/offer_terms.dart';
import 'package:cora/features/store_browse/domain/store_detail.dart';
import 'package:cora/features/store_browse/presentation/pages/store_detail_page.dart';
import 'package:cora/features/discovery/presentation/pages/creator_discovery_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';
import '../discovery/fake_discovery_repository.dart';
import 'creator_app_harness.dart';
import 'fake_store_browse_repository.dart';

/// 하단 메뉴의 항목. 08의 카드에도 `관심`(도장) 같은 글자가 있어서 메뉴 안에서만 찾는다.
Finder _navItem(String label) =>
    find.descendant(of: find.byType(CoraBottomNav), matching: find.text(label));

Future<void> _openFirstStore(WidgetTester tester) async {
  await tester.tap(find.text('한그릇 라멘'));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadAppFonts);

  group('creator home (discovery)', () {
    testWidgets('opens the discovery screen with the store card', (
      tester,
    ) async {
      await pumpCreatorApp(tester);

      expect(currentPath(tester), AppRoutes.creator);
      expect(find.byType(CreatorDiscoveryPage), findsOneWidget);
      expect(find.text('내 원칙과 맞는 가게 1 / 1'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('식사권 + 조회수 수당'), findsOneWidget);
      // 옛 공개된 가게 목록은 더 이상 홈이 아니다.
      expect(find.text('공개된 가게'), findsNothing);
      // 같은 시·도라서 시·도 표지는 없다.
      expect(find.text('서울특별시'), findsNothing);
    });

    testWidgets('marks a store in another province', (tester) async {
      final stores = FakeStoreBrowseRepository(
        stores: [
          ramenStore(id: '2', name: '바다 국수', regionSido: '부산광역시'),
          ramenStore(id: '1'),
        ],
      );
      await pumpCreatorApp(tester, stores: stores);

      expect(find.text('부산광역시'), findsOneWidget);
      expect(find.text('서울특별시'), findsNothing);

      await tester.tap(find.text('바다 국수'));
      await tester.pumpAndSettle();
      // 상세에도 같은 시·도 표지가 사진 위에 붙는다.
      expect(find.text('부산광역시'), findsOneWidget);
      expect(find.text('소상공인'), findsOneWidget);
    });

    testWidgets(
      'shows no region chip on card or detail for a nationwide creator',
      (tester) async {
        final stores = FakeStoreBrowseRepository(
          stores: [ramenStore(id: '2', name: '바다 국수', regionSido: '부산광역시')],
        );
        await pumpCreatorApp(tester, stores: stores, nationwide: true);

        expect(find.text('바다 국수'), findsOneWidget);
        expect(find.text('부산광역시'), findsNothing);

        await tester.tap(find.text('바다 국수'));
        await tester.pumpAndSettle();
        expect(find.text('소상공인'), findsOneWidget);
        expect(find.text('부산광역시'), findsNothing);
      },
    );

    testWidgets('shows the empty message', (tester) async {
      await pumpCreatorApp(
        tester,
        stores: FakeStoreBrowseRepository(stores: []),
      );
      expect(find.text('아직 추천할 가게가 없어요.'), findsOneWidget);
    });

    testWidgets('shows an error with retry when loading fails', (tester) async {
      final discovery = FakeDiscoveryRepository(
        campaignCards: [discoveryStore('1')],
      )..failCampaignFetch = true;
      await pumpCreatorApp(tester, discovery: discovery);
      expect(find.text('추천을 불러오지 못했어요'), findsOneWidget);

      discovery.failCampaignFetch = false;
      await tester.tap(find.text('다시 시도'));
      await tester.pumpAndSettle();
      expect(find.text('한그릇 라멘'), findsOneWidget);
    });

    testWidgets('has the creator menu and opens collaboration', (tester) async {
      await pumpCreatorApp(tester);
      for (final label in ['발견', '관심', '대화', '협업', '프로필']) {
        expect(_navItem(label), findsOneWidget);
      }
      await tester.tap(_navItem('협업'));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.creatorOffers);
      // 머리 제목과 요약 상자의 칸 이름이 같은 글이다.
      expect(find.text('받은 오퍼'), findsNWidgets(2));
    });

    testWidgets('the chat menu item opens the conversation list', (
      tester,
    ) async {
      await pumpCreatorApp(tester);
      await tester.tap(_navItem('대화'));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.chats);
      expect(find.text('준비 중이에요.'), findsNothing);
    });

    testWidgets('the profile menu item opens the profile menu', (tester) async {
      await pumpCreatorApp(tester);
      await tester.tap(_navItem('프로필'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.profile);
      // 보관함과 대표 게시물이 있는 메뉴다.
      expect(find.text('보관함'), findsOneWidget);
      expect(find.text('대표 게시물'), findsOneWidget);
      expect(find.text('준비 중이에요.'), findsNothing);

      await tester.tap(find.text('대표 게시물'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.creatorFeaturedPosts);
    });

    testWidgets('the interests menu item opens the interests screen', (
      tester,
    ) async {
      await pumpCreatorApp(tester);
      await tester.tap(_navItem('관심'));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.creatorInterests);
      expect(find.text('저장함'), findsOneWidget);
      expect(find.text('준비 중이에요.'), findsNothing);
    });
  });

  group('store detail (D2)', () {
    testWidgets('store photo is a Hero from the card to detail', (
      tester,
    ) async {
      await pumpCreatorApp(tester);
      Hero hero() => tester.widget<Hero>(find.byType(Hero));
      expect(hero().tag, 'store:1');

      await _openFirstStore(tester);
      expect(topPath(tester), '/creator/stores/1');
      expect(find.byType(Hero), findsOneWidget);
      expect(hero().tag, 'store:1');
    });

    testWidgets('D2 shows the reward in the new wording and the two buttons', (
      tester,
    ) async {
      await pumpCreatorApp(tester);
      await _openFirstStore(tester);

      expect(find.text('라멘집, 성수동'), findsOneWidget);
      expect(find.text('한그릇 라멘'), findsOneWidget);
      expect(find.text('소상공인'), findsOneWidget);
      expect(find.text('릴스 1편을 만들어 줄\n크리에이터를 찾아요'), findsOneWidget);
      expect(find.text('보상'), findsOneWidget);
      expect(find.text('식사권 40,000원 · 2인 + 조회수 수당'), findsOneWidget);
      expect(find.text('1,000회당 2,000원 · 1인 최대 60,000원'), findsOneWidget);
      expect(find.text('찍기 좋은 시간'), findsOneWidget);
      expect(find.text('오후 3시 – 5시'), findsOneWidget);
      expect(find.text('지원 조건'), findsOneWidget);
      expect(find.text('팔로워 무관'), findsOneWidget);
      expect(find.textContaining('진한 국물을 12시간'), findsOneWidget);
      expect(
        find.text('이 가게라면 이렇게 찍겠다 · 한 줄 · 조회수가 없어도 지원할 수 있어요'),
        findsOneWidget,
      );
      expect(find.text('내 방식으로 제안'), findsOneWidget);
      expect(find.text('조건 그대로 지원'), findsOneWidget);
      // 옛 버튼은 없다.
      expect(find.text('가게 정보'), findsNothing);
      expect(find.text('지원하기'), findsNothing);
      // 같은 시·도라서 시·도 표지는 없다.
      expect(find.text('서울특별시'), findsNothing);
    });

    testWidgets('D2 has no second reward line without view pay', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository(
        stores: [
          ramenStore(
            terms: const OfferTerms(
              format: ContentFormat.reels,
              reward: Reward(voucher: Voucher(name: '식사권', value: 40000)),
            ),
          ),
        ],
      );
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      expect(find.text('식사권 40,000원'), findsWidgets);
      expect(find.textContaining('1,000회당'), findsNothing);
    });

    testWidgets('D2 applies with the one line pitch', (tester) async {
      final stores = FakeStoreBrowseRepository();
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      await tester.enterText(find.byType(TextField), '  김 오르는 첫 숟가락을 슬로모션으로 ');
      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();

      expect(stores.applied, ['1']);
      expect(stores.pitches, ['김 오르는 첫 숟가락을 슬로모션으로']);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);
      expect(find.text('취소'), findsOneWidget);
      expect(find.text('조건 그대로 지원'), findsNothing);
      // 한 줄 칸은 지원한 뒤에도 남고, 쓴 글이 그대로 보이며 더는 고칠 수 없다.
      expect(
        find.text('이 가게라면 이렇게 찍겠다 · 한 줄 · 조회수가 없어도 지원할 수 있어요'),
        findsOneWidget,
      );
      final field = tester.widget<TextField>(find.byType(TextField));
      expect(field.controller!.text, '  김 오르는 첫 숟가락을 슬로모션으로 ');
      expect(field.readOnly, isTrue);
    });

    testWidgets('D2 keeps the pitch box once applied from an earlier visit', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()
        ..statuses['1'] = MyApplicationStatus.applied;
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      expect(
        find.text('이 가게라면 이렇게 찍겠다 · 한 줄 · 조회수가 없어도 지원할 수 있어요'),
        findsOneWidget,
      );
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);
    });

    testWidgets('D2 applies without a pitch and limits it to 100 characters', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository();
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      await tester.enterText(find.byType(TextField), '가' * 120);
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        hasLength(100),
      );

      await tester.enterText(find.byType(TextField), '   ');
      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();
      expect(stores.pitches, [null]);
    });

    testWidgets('cancels an application', (tester) async {
      final stores = FakeStoreBrowseRepository()
        ..statuses['1'] = MyApplicationStatus.applied;
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsOneWidget);

      await tester.tap(find.text('취소'));
      await tester.pumpAndSettle();

      expect(stores.cancelled, ['1']);
      expect(find.text('조건 그대로 지원'), findsOneWidget);
      expect(find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'), findsNothing);
    });

    testWidgets('points to the offer inbox once offered', (tester) async {
      final stores = FakeStoreBrowseRepository()
        ..statuses['1'] = MyApplicationStatus.offered;
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      expect(find.text('오퍼가 도착했어요.'), findsOneWidget);
      expect(find.text('조건 그대로 지원'), findsNothing);
      // 열린 제안이 없으면 내 방식으로 제안도 없다.
      expect(find.text('내 방식으로 제안'), findsNothing);

      await tester.tap(find.text('오퍼 보기'));
      await tester.pumpAndSettle();
      expect(topPath(tester), AppRoutes.creatorOffers);
      // 머리 제목과 요약 상자의 칸 이름이 같은 글이다.
      expect(find.text('받은 오퍼'), findsNWidgets(2));
    });

    testWidgets('offers my own way on an open offer when it is my turn', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()
        ..statuses['1'] = MyApplicationStatus.offered
        ..openOffers['1'] = const MyOpenOffer(
          offerId: 'o-1',
          latestVersion: 1,
          myTurn: true,
        );
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      expect(find.text('오퍼가 도착했어요.'), findsOneWidget);
      expect(find.text('오퍼 보기'), findsOneWidget);
      expect(find.text('내 방식으로 제안'), findsOneWidget);
    });

    testWidgets('disables my own way and waits when it is not my turn', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()
        ..statuses['1'] = MyApplicationStatus.offered
        ..openOffers['1'] = const MyOpenOffer(
          offerId: 'o-1',
          latestVersion: 2,
          myTurn: false,
        );
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      expect(find.text('광고주의 답을 기다리고 있어요.'), findsOneWidget);
      expect(find.text('오퍼가 도착했어요.'), findsNothing);
      expect(find.text('조건 그대로 지원'), findsNothing);
      expect(
        tester.getSemantics(find.bySemanticsLabel('내 방식으로 제안')),
        matchesSemantics(
          label: '내 방식으로 제안',
          isButton: true,
          hasEnabledState: true,
          isEnabled: false,
        ),
      );
    });

    testWidgets(
      'syncs with the server when the application changed meanwhile',
      (tester) async {
        // 지원하려는 사이 사장님이 오퍼를 보냈다(409): 서버의 지금 상태로 맞춘다.
        final stores = FakeStoreBrowseRepository()..conflictOnChange = true;
        await pumpCreatorApp(tester, stores: stores);
        await _openFirstStore(tester);

        await tester.tap(find.text('조건 그대로 지원'));
        await tester.pumpAndSettle();

        expect(find.text('오퍼가 도착했어요.'), findsOneWidget);
      },
    );

    testWidgets(
      'asks for the device notification permission after the first application',
      (tester) async {
        final messaging = FakePushMessaging();
        final stores = FakeStoreBrowseRepository()..failApply = true;
        await pumpCreatorApp(
          tester,
          stores: stores,
          overrides: [pushMessagingProvider.overrideWithValue(messaging)],
        );
        await _openFirstStore(tester);

        // 지원이 실패하면 묻지 않는다.
        await tester.tap(find.text('조건 그대로 지원'));
        await tester.pumpAndSettle();
        expect(messaging.permissionRequests, 0);
        // 토스트가 단추를 덮고 있으니 사라진 뒤에 다시 누른다.
        await tester.pump(const Duration(seconds: 4));

        stores.failApply = false;
        await tester.tap(find.text('조건 그대로 지원'));
        await tester.pumpAndSettle();
        expect(messaging.permissionRequests, 1);
      },
    );

    testWidgets('toasts every time applying fails and not after it works', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()..failApply = true;
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();

      // 토스트로만 뜨고 단추 위 본문에는 남지 않는다.
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(StoreDetailPage),
          matching: find.text('처리하지 못했어요. 다시 시도해 주세요.'),
        ),
        findsNothing,
      );
      expect(find.text('조건 그대로 지원'), findsOneWidget);

      // 토스트가 사라진 뒤 같은 실패가 또 나도 다시 뜬다.
      await tester.pump(const Duration(seconds: 4));
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsNothing);
      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 4));

      // 성공했는데 지난 실패 문구가 다시 토스트로 뜨지 않는다.
      stores.failApply = false;
      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();
      expect(find.text('처리하지 못했어요. 다시 시도해 주세요.'), findsNothing);
    });

    testWidgets('uses the canvas colors in dark mode', (tester) async {
      tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
      addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      final stores = FakeStoreBrowseRepository();
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);

      Color fill(String label) {
        final box = tester.widget<Container>(
          find
              .ancestor(of: find.text(label), matching: find.byType(Container))
              .first,
        );
        return (box.decoration! as BoxDecoration).color!;
      }

      // `내 방식으로 제안` #2A2D33, `조건 그대로 지원` #C6FF3D.
      expect(fill('내 방식으로 제안'), const Color(0xFF2A2D33));
      expect(fill('조건 그대로 지원'), const Color(0xFFC6FF3D));

      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();
      // 지원했어요 칸은 #1C1E22, 취소 버튼은 #FFFFFF.
      expect(fill('취소'), const Color(0xFFFFFFFF));
      final panel = tester.widget<DecoratedBox>(
        find
            .ancestor(
              of: find.text('지원했어요. 광고주가 고르면 오퍼가 도착해요.'),
              matching: find.byType(DecoratedBox),
            )
            .first,
      );
      expect(
        (panel.decoration as BoxDecoration).color,
        const Color(0xFF1C1E22),
      );
    });

    testWidgets('shows a placeholder when there is no shooting time', (
      tester,
    ) async {
      final stores = FakeStoreBrowseRepository()
        ..intro = null
        ..bestShootingTime = null;
      await pumpCreatorApp(tester, stores: stores);
      await _openFirstStore(tester);
      // 찍기 좋은 시간이 없으면 칸은 남고 값만 `아직 없어요`다.
      expect(find.text('아직 없어요'), findsOneWidget);
    });

    testWidgets(
      'tells the creator to book before visiting on the store detail',
      (tester) async {
        const notice = '예약이 필요한 가게예요. 방문 전에 가게에 예약해 주세요.';
        await pumpCreatorApp(
          tester,
          stores: FakeStoreBrowseRepository()..reservationRequired = true,
        );
        await _openFirstStore(tester);

        expect(find.text(notice), findsOneWidget);
        // 방문 정보(찍기 좋은 시간) 바로 아래, 소개 글 위에 있다.
        final visitInfo = tester.getBottomLeft(find.text('오후 3시 – 5시'));
        final line = tester.getTopLeft(find.text(notice));
        final intro = tester.getTopLeft(find.textContaining('진한 국물을 12시간'));
        expect(line.dy, greaterThan(visitInfo.dy));
        expect(line.dy, lessThan(intro.dy));
      },
    );

    testWidgets('leaves out the booking line when no reservation is needed', (
      tester,
    ) async {
      await pumpCreatorApp(tester);
      await _openFirstStore(tester);

      expect(find.textContaining('예약'), findsNothing);
    });

    testWidgets('back returns to the discovery screen', (tester) async {
      await pumpCreatorApp(tester);
      await _openFirstStore(tester);
      await tester.tap(find.bySemanticsLabel('뒤로'));
      await tester.pumpAndSettle();
      expect(currentPath(tester), AppRoutes.creator);
      expect(find.byType(CreatorDiscoveryPage), findsOneWidget);
      expect(find.byType(StoreDetailPage), findsNothing);
    });
  });

  group('text scale', () {
    testWidgets('does not overflow at 1.3x text scale', (tester) async {
      await pumpCreatorApp(
        tester,
        smallPhoneLargeText: true,
        // 예약 안내 줄까지 있는 가장 긴 모양으로 본다.
        stores: FakeStoreBrowseRepository(
          stores: [ramenStore(regionSido: '부산광역시')],
        )..reservationRequired = true,
      );
      expect(tester.takeException(), isNull);

      await tester.tap(find.text('한그릇 라멘'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('조건 그대로 지원'), findsOneWidget);

      await tester.tap(find.text('조건 그대로 지원'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  });

  test('creator menu has five items', () {
    expect(CoraCreatorNavItems.items, hasLength(5));
  });
}
