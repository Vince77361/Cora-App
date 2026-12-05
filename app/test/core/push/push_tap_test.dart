import 'package:cora/core/navigation/app_routes.dart';
import 'package:cora/core/push/fake_push_messaging.dart';
import 'package:cora/core/push/push_messaging.dart';
import 'package:cora/core/push/push_providers.dart';
import 'package:cora/core/push/push_target.dart';
import 'package:cora/features/creator_profile/domain/creator_profile.dart';
import 'package:cora/features/creator_profile/domain/creator_profile_repository.dart';
import 'package:cora/features/store_browse/domain/store_browse_repository.dart';
import 'package:cora/features/notifications/domain/notification_repository.dart';
import 'package:cora/features/notifications/presentation/viewmodels/unread_count_view_model.dart';
import 'package:cora/features/onboarding/domain/user_role.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../features/auth/fake_auth_repository.dart';
import '../../features/creator_profile/fake_creator_profile_repository.dart';
import '../../features/store_browse/fake_store_browse_repository.dart';
import '../../features/store_onboarding/store_app_harness.dart' show topPath;
import '../../features/notifications/fake_notification_repository.dart';
import '../../features/onboarding/fake_me_repository.dart';
import '../../support/load_app_fonts.dart';
import '../../support/pump_cora_app.dart';

void main() {
  setUpAll(loadAppFonts);

  group('pushTargetToLocation', () {
    test('uses the same table as the notification list rows', () {
      expect(
        pushTargetToLocation(
          targetKind: 'CONVERSATION',
          targetId: 'room-1',
          role: UserRole.creator,
        ),
        AppRoutes.chat('room-1'),
      );
      expect(
        pushTargetToLocation(
          targetKind: 'STORE_APPLICANTS',
          role: UserRole.store,
        ),
        AppRoutes.storeApplicants,
      );
    });

    test('falls back to the role home for kinds without a screen', () {
      // 없어진 화면의 옛 알림, 모르는 종류, 필요한 ID가 없는 알림은 첫 화면으로 간다.
      for (final kind in ['MATCH', 'NO_SUCH_KIND', 'COLLABORATION']) {
        final location = pushTargetToLocation(
          targetKind: kind,
          role: UserRole.store,
        );
        expect(location, isNotNull, reason: kind);
        expect(location, isNot(AppRoutes.chat('x')), reason: kind);
      }
    });
  });

  group('PushTap.fromData', () {
    test('reads the string data the server sends', () {
      final tap = PushTap.fromData({
        'notificationId': 'n1',
        'targetKind': 'CONVERSATION',
        'targetId': 'room-1',
        'role': 'CREATOR',
      });

      expect(tap?.targetKind, 'CONVERSATION');
      expect(tap?.targetId, 'room-1');
      expect(tap?.role, UserRole.creator);
      expect(tap?.notificationId, 'n1');
    });

    test('treats missing and empty values as absent', () {
      final tap = PushTap.fromData({'targetKind': 'WALLET', 'targetId': ''});

      expect(tap?.targetId, isNull);
      expect(tap?.role, isNull);
      expect(tap?.notificationId, isNull);
    });

    test('ignores data without a target kind', () {
      expect(PushTap.fromData({'targetId': 'x'}), isNull);
    });
  });

  group('tapping a notification', () {
    late FakeNotificationRepository notifications;

    setUp(
      () => notifications = FakeNotificationRepository(
        items: canvasNotifications(DateTime.utc(2026, 12, 6, 9)),
      ),
    );

    Future<void> pump(
      WidgetTester tester, {
      required FakePushMessaging messaging,
      FakeMeRepository? me,
      FakeAuthRepository? auth,
    }) => pumpCoraApp(
      tester,
      auth:
          auth ??
          FakeAuthRepository(session: FakeAuthRepository.signedInSession),
      me: me ?? FakeMeRepository(role: UserRole.creator),
      overrides: [
        pushMessagingProvider.overrideWithValue(messaging),
        notificationRepositoryProvider.overrideWithValue(notifications),
        // 프로필이 있는 크리에이터의 진입 경로(`/creator`)와 홈이 읽는 가게 목록.
        creatorProfileRepositoryProvider.overrideWithValue(
          FakeCreatorProfileRepository(
            profile: const CreatorProfile(
              displayName: '서윤',
              regionSido: '서울특별시',
            ),
          ),
        ),
        storeBrowseRepositoryProvider.overrideWithValue(
          FakeStoreBrowseRepository(),
        ),
      ],
    );

    testWidgets(
      'opens the conversation when a message notification is tapped from a cold start',
      (tester) async {
        final messaging = FakePushMessaging(
          initial: const PushTap(
            targetKind: 'CONVERSATION',
            targetId: 'room-1',
            role: UserRole.creator,
          ),
        );

        await pump(tester, messaging: messaging);

        expect(topPath(tester), AppRoutes.chat('room-1'));
      },
    );

    testWidgets('opens the conversation when tapped while the app is running', (
      tester,
    ) async {
      final messaging = FakePushMessaging();
      await pump(tester, messaging: messaging);

      messaging.tap(
        const PushTap(targetKind: 'CONVERSATION', targetId: 'room-2'),
      );
      await tester.pumpAndSettle();

      expect(topPath(tester), AppRoutes.chat('room-2'));
    });

    testWidgets(
      'switches role before opening a notification sent to another role',
      (tester) async {
        final me = FakeMeRepository(role: UserRole.store);
        final messaging = FakePushMessaging(
          initial: const PushTap(
            targetKind: 'OFFER_INBOX',
            role: UserRole.creator,
          ),
        );

        await pump(tester, messaging: messaging, me: me);

        expect(me.savedRole, UserRole.creator);
        expect(topPath(tester), AppRoutes.creatorOffers);
      },
    );

    testWidgets('keeps the current role when the push names no role', (
      tester,
    ) async {
      final me = FakeMeRepository(role: UserRole.creator);
      final messaging = FakePushMessaging(
        initial: const PushTap(targetKind: 'OFFER_INBOX'),
      );

      await pump(tester, messaging: messaging, me: me);

      expect(me.updateCalls, 0);
      expect(topPath(tester), AppRoutes.creatorOffers);
    });

    testWidgets('marks the notification read when it is opened from a push', (
      tester,
    ) async {
      final messaging = FakePushMessaging(
        initial: const PushTap(
          targetKind: 'OFFER_INBOX',
          role: UserRole.creator,
          notificationId: 'n3',
        ),
      );

      await pump(tester, messaging: messaging);

      expect(notifications.readIds, ['n3']);
    });

    testWidgets('refreshes the unread count after a push marks a row read', (
      tester,
    ) async {
      final messaging = FakePushMessaging();
      await pump(tester, messaging: messaging);
      final container = containerOf(tester);
      // 종의 숫자가 이미 읽힌 상태에서 푸시를 누른다(홈이 열려 있는 앱).
      expect(await container.read(unreadCountViewModelProvider.future), 2);

      messaging.tap(
        const PushTap(
          targetKind: 'OFFER_INBOX',
          role: UserRole.creator,
          notificationId: 'n1',
        ),
      );
      await tester.pumpAndSettle();

      expect(notifications.readIds, ['n1']);
      expect(container.read(unreadCountViewModelProvider).value, 1);
    });

    testWidgets('keeps the unread count when marking read fails', (
      tester,
    ) async {
      notifications.failRead = true;
      final messaging = FakePushMessaging();
      await pump(tester, messaging: messaging);
      final container = containerOf(tester);
      expect(await container.read(unreadCountViewModelProvider.future), 2);

      messaging.tap(
        const PushTap(
          targetKind: 'OFFER_INBOX',
          role: UserRole.creator,
          notificationId: 'n1',
        ),
      );
      await tester.pumpAndSettle();

      expect(container.read(unreadCountViewModelProvider).value, 2);
    });

    testWidgets('does not mark anything read for a push without a row', (
      tester,
    ) async {
      final messaging = FakePushMessaging(
        initial: const PushTap(targetKind: 'WALLET', role: UserRole.creator),
      );

      await pump(tester, messaging: messaging);

      expect(notifications.readIds, isEmpty);
    });

    testWidgets('leaves a signed out user on the sign in flow', (tester) async {
      final messaging = FakePushMessaging(
        initial: const PushTap(targetKind: 'CONVERSATION', targetId: 'room-1'),
      );

      await pump(tester, messaging: messaging, auth: FakeAuthRepository());

      expect(topPath(tester), isNot(AppRoutes.chat('room-1')));
    });

    testWidgets('still opens the app when marking read fails', (tester) async {
      notifications.failRead = true;
      final messaging = FakePushMessaging(
        initial: const PushTap(
          targetKind: 'CONVERSATION',
          targetId: 'room-1',
          notificationId: 'n3',
        ),
      );

      await pump(tester, messaging: messaging);

      expect(topPath(tester), AppRoutes.chat('room-1'));
    });
  });
}
