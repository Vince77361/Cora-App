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
///
/// 도는 동안 [switchingAccountProvider]가 켜져 화면이 줄을 잠그고 진행 표시를 보인다. [onDone]은 결과가 나온 직후,
/// 이동과 토스트보다 먼저 불린다(시트가 자기를 닫는다).
Future<SwitchResult> switchToSavedAccount(
  BuildContext context,
  WidgetRef ref,
  String userId, {
  VoidCallback? onDone,
}) async {
  // 바뀌고 나면 이 화면이 사라질 수 있으니 오래 사는 것들을 미리 잡아 둔다.
  final router = GoRouter.of(context);
  final container = ProviderScope.containerOf(context);
  final switching = container.read(switchingAccountProvider.notifier);
  if (container.read(switchingAccountProvider)) return SwitchResult.busy;
  switching.set(true);
  final SwitchResult result;
  try {
    result = await container.read(accountSwitcherProvider).switchTo(userId);
  } finally {
    switching.set(false);
  }
  onDone?.call();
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
  return result;
}

/// `다른 계정으로 로그인`. 지금 세션을 목록에 저장하고(로그아웃하지 않는다) 이 기기의 푸시 등록을 푼 뒤 로그인
/// 첫 화면을 위에 연다. 새로 로그인하면 그 계정이 목록에 더해지고, 뒤로 가면 원래 계정으로 남는다(푸시도 되돌린다).
/// 준비하는 동안 [switchingAccountProvider]가 켜진다. [onDone]은 준비가 끝난 직후, 화면을 열기 전에 불린다.
Future<void> startAddAccount(
  BuildContext context,
  WidgetRef ref, {
  VoidCallback? onDone,
}) async {
  final router = GoRouter.of(context);
  final container = ProviderScope.containerOf(context);
  final switching = container.read(switchingAccountProvider.notifier);
  if (container.read(switchingAccountProvider)) return;
  switching.set(true);
  try {
    await container.read(accountSwitcherProvider).prepareToAdd();
  } finally {
    switching.set(false);
  }
  onDone?.call();
  container.read(addingAccountProvider.notifier).begin();
  // 로그인한 사용자가 아니면 begin이 켜지지 않고, 라우터가 이 이동을 로그인 화면 그대로 둔다.
  unawaited(router.push(AppRoutes.login));
}
