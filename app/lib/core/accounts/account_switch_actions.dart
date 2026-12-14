import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../navigation/app_routes.dart';
import '../ui/cora_toast.dart';
import 'account_providers.dart';
import 'account_switcher.dart';
import 'account_texts.dart';

/// 저장된 계정 [userId]로 바꾼다(계정 전환 시트와 로그인 첫 화면이 같이 쓴다).
///
/// 바뀌면 역할에 맞는 첫 화면으로 보낸다. 새로 로그인했을 때와 같은 자리다: 옛 계정의 쌓인 화면을 버리고,
/// 내 정보를 다시 읽은 뒤 라우터가 역할 홈으로 보낸다. 실패하면 토스트만 띄우고 지금 자리에 머문다.
Future<void> switchToSavedAccount(
  BuildContext context,
  WidgetRef ref,
  String userId,
) async {
  // 바뀌고 나면 이 화면이 사라질 수 있으니 오래 사는 라우터를 미리 잡아 둔다.
  final router = GoRouter.of(context);
  final result = await ref.read(accountSwitcherProvider).switchTo(userId);
  switch (result) {
    case SwitchResult.switched:
      router.go(AppRoutes.splash);
    case SwitchResult.alreadyCurrent:
    case SwitchResult.busy:
      break;
    case SwitchResult.reloginNeeded:
      if (context.mounted) showCoraToast(context, AccountTexts.reloginNeeded);
    case SwitchResult.failed:
      if (context.mounted) showCoraToast(context, AccountTexts.tryLater);
  }
}

/// `다른 계정으로 로그인`. 지금 세션을 목록에 저장하고(로그아웃하지 않는다) 로그인 첫 화면을 위에 연다.
/// 새로 로그인하면 그 계정이 목록에 더해지고, 뒤로 가면 원래 계정으로 남는다.
Future<void> startAddAccount(BuildContext context, WidgetRef ref) async {
  final router = GoRouter.of(context);
  await ref.read(accountSwitcherProvider).saveCurrent();
  ref.read(addingAccountProvider.notifier).begin();
  // 로그인한 사용자가 아니면 begin이 켜지지 않고, 라우터가 이 이동을 로그인 화면 그대로 둔다.
  unawaited(router.push(AppRoutes.login));
}
