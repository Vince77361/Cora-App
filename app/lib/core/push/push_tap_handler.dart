import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/current_user_provider.dart';
import '../../features/notifications/domain/notification_repository.dart';
import '../../features/notifications/presentation/viewmodels/notifications_view_model.dart';
import '../../features/notifications/presentation/viewmodels/unread_count_view_model.dart';
import '../../features/onboarding/domain/me.dart';
import '../../features/onboarding/domain/me_repository_provider.dart';
import '../../features/onboarding/presentation/viewmodels/me_view_model.dart';
import '../navigation/app_router.dart';
import '../navigation/app_routes.dart';
import '../navigation/role_entry.dart';
import 'push_messaging.dart';
import 'push_target.dart';

/// 알림을 눌러 앱이 열렸을 때 그 알림이 가리키는 화면으로 간다. 앱이 꺼진 채로 눌렀을 때(콜드 스타트)와 켜진 채로 눌렀을 때가 같다.
class PushTapHandler {
  PushTapHandler(this._ref);

  final Ref _ref;

  Future<void> open(PushTap tap) async {
    try {
      // 콜드 스타트에서는 로그인과 내 정보가 아직 준비 중이다. 세션을 읽은 뒤 내 정보가 정해질 때까지 기다린다.
      final me = await _settledMe();
      // 로그아웃 상태, 동의 전, 역할 선택 전에는 알림이 가리키는 화면을 열 수 없다. 그 흐름을 먼저 마치게 둔다.
      if (me == null || me.consentRequired || me.role == null) return;
      var role = me.role!;
      final target = tap.role;
      if (target != null && target != role) {
        // 한 계정에 역할이 둘이다. 알림을 받은 역할로 먼저 바꾼 뒤 그 화면을 연다.
        final updated = await _ref
            .read(meRepositoryProvider)
            .updateRole(target);
        if (!_ref.mounted) return;
        _ref.read(meViewModelProvider.notifier).replace(updated);
        role = updated.role ?? target;
      }
      final location = pushTargetToLocation(
        targetKind: tap.targetKind,
        targetId: tap.targetId,
        role: role,
      );
      final home = roleHomePath(role);
      final router = _ref.read(appRouterProvider);
      // 홈 위에 쌓아 뒤로 가기가 홈으로 돌아오게 한다.
      router.go(home);
      if (location != null && location != home) {
        unawaited(router.push<void>(location, extra: AppRoutes.stacked));
      }
      final notificationId = tap.notificationId;
      if (notificationId != null) unawaited(_markRead(notificationId));
    } catch (error) {
      // 이동하지 못해도 앱은 그대로 쓸 수 있다. 알림 내용은 남기지 않는다.
      if (kDebugMode) debugPrint('[push] 알림 열기 실패: ${error.runtimeType}');
    }
  }

  /// 로그인한 사용자의 내 정보. 로그아웃 상태이거나 정해지지 않으면 null이다.
  ///
  /// 세션을 읽은 직후의 내 정보는 로그아웃 때의 null일 수 있고(아직 불러오기 전), 곧 불러오기가 시작된다.
  /// 그 null로 결론 내리지 않으려고 값이 생기거나 오류가 나거나 [_settleTimeout]이 지날 때까지 지켜본다.
  Future<Me?> _settledMe() async {
    final session = await _ref.read(authSessionProvider.future);
    if (session == null) return null;
    final settled = Completer<Me?>();
    final subscription = _ref.listen<AsyncValue<Me?>>(meViewModelProvider, (
      _,
      next,
    ) {
      _settle(settled, next);
    }, fireImmediately: true);
    try {
      return await settled.future.timeout(
        _settleTimeout,
        onTimeout: () => null,
      );
    } finally {
      subscription.close();
    }
  }

  static void _settle(Completer<Me?> settled, AsyncValue<Me?> value) {
    if (settled.isCompleted || value.isLoading) return;
    if (value.hasError) {
      settled.complete(null);
    } else if (value.value != null) {
      settled.complete(value.value);
    }
  }

  /// 내 정보를 기다려 줄 최대 시간. 서버에 닿지 못하는 채로 이동 요청을 붙들고 있지 않는다.
  static const _settleTimeout = Duration(seconds: 15);

  Future<void> _markRead(String id) async {
    try {
      await _ref.read(notificationRepositoryProvider).read(id);
      // 알림함이 읽음 처리할 때와 같이 종의 숫자와 열려 있는 목록을 서버 값으로 다시 맞춘다.
      if (_ref.mounted) {
        _ref.invalidate(unreadCountViewModelProvider);
        _ref.invalidate(notificationsViewModelProvider);
      }
    } catch (_) {
      // 읽음 표시가 안 돼도 알림함에서 다시 읽음으로 바꿀 수 있다.
    }
  }
}

final pushTapHandlerProvider = Provider<PushTapHandler>(PushTapHandler.new);
