import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/current_user_provider.dart';
import '../theme/cora_colors.dart';
import '../theme/cora_shapes.dart';
import '../theme/cora_text_styles.dart';
import '../ui/cora_pressable.dart';
import '../ui/cora_state_view.dart';
import 'account_providers.dart';
import 'account_switch_actions.dart';
import 'account_texts.dart';
import 'saved_account_tile.dart';

/// `계정 전환` 시트(설계·시안 없음: 기존 시트와 목록 줄의 모양을 따른다). 저장된 계정마다 한 줄이고 지금 계정에는
/// 체크가 있다. 마지막 줄은 `다른 계정으로 로그인`이다.
///
/// 줄을 누르면 시트가 열린 채로 전환을 하고(그동안 줄을 잠그고 `불러오는 중`을 보인다), 끝나면 스스로 닫은 뒤
/// [context]의 화면에서 이동과 토스트를 이어서 한다.
Future<void> showAccountSwitchSheet(BuildContext context, WidgetRef ref) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // 바탕은 시트 안에서 칠한다. 시트가 열린 채 밝기가 바뀌어도 따라가게 한다.
    backgroundColor: Colors.transparent,
    barrierColor: context.colors.scrim.withValues(alpha: 0.4),
    elevation: 0,
    showDragHandle: false,
    // 끌어 내려 닫기는 PopScope를 거치지 않아 전환 중에도 시트가 닫힌다. 손잡이는 그림일 뿐이므로 끈다.
    enableDrag: false,
    builder: (sheetContext) => DecoratedBox(
      decoration: BoxDecoration(
        color: sheetContext.colors.background,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(CoraRadius.xxl),
        ),
      ),
      child: AccountSwitchSheet(host: context),
    ),
  );
}

/// 시트의 안쪽. 손잡이, 제목(19/700), 계정 줄들, 마지막 `다른 계정으로 로그인` 줄.
class AccountSwitchSheet extends ConsumerWidget {
  /// [host]는 시트를 연 화면의 context다. 이동과 토스트는 시트가 닫힌 뒤에도 남는 이 화면에서 한다.
  const AccountSwitchSheet({super.key, required this.host});

  final BuildContext host;

  @visibleForTesting
  static const addKey = ValueKey<String>('AccountSwitchSheet.add');
  @visibleForTesting
  static ValueKey<String> accountKey(String userId) =>
      ValueKey<String>('AccountSwitchSheet.account.$userId');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final accounts = ref.watch(savedAccountsProvider).value ?? const [];
    final currentId = ref.watch(currentUserIdProvider);
    final switching = ref.watch(switchingAccountProvider);
    final bottom = math.max(28.0, MediaQuery.viewPaddingOf(context).bottom);
    // 시트를 닫는 것은 전환이 끝난 직후의 onDone이 한다. 도는 동안 사용자가 닫으면 화면이 어정쩡해진다.
    void close() {
      // 시트가 닫히는 중이거나 이미 닫혔으면 pop이 시트 아래의 화면을 닫을 수 있어서, 시트가 맨 위일 때만 닫는다.
      if (context.mounted && ModalRoute.of(context)?.isCurrent == true) {
        Navigator.of(context).pop();
      }
    }

    return PopScope(
      canPop: !switching,
      child: Padding(
        padding: EdgeInsets.only(top: 12, bottom: bottom),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: ExcludeSemantics(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: c.line,
                      borderRadius: BorderRadius.circular(3),
                    ),
                    child: const SizedBox(width: 40, height: 5),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 20, 24, 8),
                child: Semantics(
                  header: true,
                  child: Text(
                    AccountTexts.switchTitle,
                    style: CoraTextStyles.heading.copyWith(color: c.text),
                  ),
                ),
              ),
              for (final account in accounts)
                SavedAccountTile(
                  key: accountKey(account.userId),
                  account: account,
                  current: account.userId == currentId,
                  // 도는 동안은 누를 수 없다(줄이 잠긴다).
                  onTap: switching
                      ? null
                      : () => unawaited(
                          switchToSavedAccount(
                            host,
                            ref,
                            account.userId,
                            onDone: close,
                          ),
                        ),
                ),
              _AddRow(
                onTap: switching
                    ? null
                    : () =>
                          unawaited(startAddAccount(host, ref, onDone: close)),
              ),
              if (switching)
                const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: CoraStateView.loading(),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _AddRow extends StatelessWidget {
  const _AddRow({required this.onTap});

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label: AccountTexts.addAccount,
    onTap: onTap,
    child: ExcludeSemantics(
      child: CoraPressable(
        key: AccountSwitchSheet.addKey,
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                AccountTexts.addAccount,
                style: CoraTextStyles.bodyLarge.copyWith(
                  fontWeight: FontWeight.w400,
                  color: context.colors.text,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
