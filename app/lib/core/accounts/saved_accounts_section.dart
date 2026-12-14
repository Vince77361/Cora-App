import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/domain/current_user_provider.dart';
import '../theme/cora_colors.dart';
import '../theme/cora_text_styles.dart';
import '../ui/cora_state_view.dart';
import 'account_providers.dart';
import 'account_switch_actions.dart';
import 'account_texts.dart';
import 'saved_account_tile.dart';

/// 로그인 첫 화면의 `저장된 계정으로 계속하기`: 작은 제목과 계정 줄들. 누르면 계정 전환과 같은 동작이다.
/// 보여 줄 계정이 없으면(저장된 것이 없거나 지금 계정뿐이다) 아무것도 그리지 않아 화면이 그대로다.
///
/// 로그인한 채로 `다른 계정으로 로그인`을 연 경우에는 지금 계정을 뺀다(자기 자신으로 계속할 일은 없다).
class SavedAccountsSection extends ConsumerWidget {
  const SavedAccountsSection({super.key});

  @visibleForTesting
  static const titleKey = ValueKey<String>('SavedAccountsSection.title');
  @visibleForTesting
  static ValueKey<String> accountKey(String userId) =>
      ValueKey<String>('SavedAccountsSection.account.$userId');

  /// 줄 높이(56)와 사이 간격(8)로 보이는 줄 수를 3개로 제한한다. 더 있으면 안에서 스크롤된다: 사진이
  /// 줄어들어도 아래 버튼이 화면 밖으로 밀리지 않게.
  static const _maxVisibleHeight = 3 * 64.0;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currentId = ref.watch(currentUserIdProvider);
    final switching = ref.watch(switchingAccountProvider);
    final accounts = [
      for (final a in ref.watch(savedAccountsProvider).value ?? const [])
        if (a.userId != currentId) a,
    ];
    if (accounts.isEmpty) return const SizedBox.shrink();
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
            child: Semantics(
              header: true,
              child: Text(
                AccountTexts.continueAs,
                key: titleKey,
                style: CoraTextStyles.caption.copyWith(color: c.textSecondary),
              ),
            ),
          ),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: _maxVisibleHeight),
            child: ListView.separated(
              shrinkWrap: true,
              padding: EdgeInsets.zero,
              itemCount: accounts.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final account = accounts[index];
                return SavedAccountTile(
                  key: accountKey(account.userId),
                  account: account,
                  filled: true,
                  // 도는 동안은 누를 수 없다(줄이 잠긴다).
                  onTap: switching
                      ? null
                      : () => unawaited(
                          switchToSavedAccount(context, ref, account.userId),
                        ),
                );
              },
            ),
          ),
          if (switching)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: CoraStateView.loading(),
            ),
        ],
      ),
    );
  }
}
