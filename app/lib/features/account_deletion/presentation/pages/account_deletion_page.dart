import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_secondary_button.dart';
import '../account_deletion_text.dart';
import '../viewmodels/account_deletion_view_model.dart';

/// 회원 탈퇴 확인(캔버스에 없다). 설정(E4)의 `회원 탈퇴`가 `push`로 연다. 탈퇴하면 로그아웃되고 라우터가 로그인(E1)으로
/// 보낸다. 서버가 막으면(진행 중인 협업·받을 금액) 서버 문구를 그대로 보여 준다.
class AccountDeletionPage extends ConsumerWidget {
  const AccountDeletionPage({super.key});

  @visibleForTesting
  static const confirmKey = ValueKey<String>('accountDeletion.confirm');
  @visibleForTesting
  static const cancelKey = ValueKey<String>('accountDeletion.cancel');
  @visibleForTesting
  static const errorKey = ValueKey<String>('accountDeletion.error');

  void _leave(BuildContext context) {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.settings);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final state =
        ref.watch(accountDeletionViewModelProvider).value ??
        const AccountDeletionState();
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            CoraPageHeader(
              title: AccountDeletionText.title,
              onBack: () => _leave(context),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 16,
                  children: [
                    Text(
                      AccountDeletionText.heading,
                      style: CoraTextStyles.title.copyWith(color: c.text),
                    ),
                    Text(
                      AccountDeletionText.removed,
                      style: CoraTextStyles.body.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                    Text(
                      AccountDeletionText.kept,
                      style: CoraTextStyles.body.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 12,
                children: [
                  if (state.error != null)
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        state.error!,
                        key: errorKey,
                        textAlign: TextAlign.center,
                        style: CoraTextStyles.meta.copyWith(color: c.text),
                      ),
                    ),
                  CoraPrimaryButton(
                    key: confirmKey,
                    label: AccountDeletionText.confirm,
                    onPressed: state.busy
                        ? null
                        : () => unawaited(
                            ref
                                .read(accountDeletionViewModelProvider.notifier)
                                .submit(),
                          ),
                  ),
                  CoraSecondaryButton(
                    key: cancelKey,
                    label: AccountDeletionText.cancel,
                    onPressed: () => _leave(context),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
