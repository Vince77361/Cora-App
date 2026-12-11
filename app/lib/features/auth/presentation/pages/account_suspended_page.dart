import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../help/presentation/help_text.dart';
import '../../../help/presentation/legal_links.dart';
import '../../../keep/presentation/widgets/keep_toast.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../domain/account_suspended_provider.dart';
import '../viewmodels/auth_view_model.dart';

/// 운영자가 이용을 정지한 계정이 보는 유일한 화면(공통 모델 19장 "사용자 이용 정지와 해제").
///
/// 라우터가 로그인한 정지 계정의 모든 경로를 이 경로로 돌려보낸다. 시안이 없는 화면이라 기존 상태 카드(F8)의 모양을
/// 그대로 쓴다. 할 수 있는 것은 정지가 풀렸는지 다시 확인하기, 1:1 문의하기(메일 작성 화면), 로그아웃뿐이다.
/// 정지 사유는 사용자에게 보이지 않는다(서버도 내려 주지 않는다).
class AccountSuspendedPage extends ConsumerStatefulWidget {
  const AccountSuspendedPage({super.key});

  static const title = '이용이 정지된 계정이에요';
  static const description = '자세한 내용은 고객센터로 문의해 주세요.';
  static const recheckLabel = '다시 확인';
  static const signOutLabel = '로그아웃';
  static const stillSuspended = '아직 이용이 정지돼 있어요. 잠시 뒤 다시 확인해 주세요.';

  /// 문의 단추의 키(시험이 찾는다).
  static const inquiryButtonKey = ValueKey('account-suspended-inquiry');

  @override
  ConsumerState<AccountSuspendedPage> createState() =>
      _AccountSuspendedPageState();
}

class _AccountSuspendedPageState extends ConsumerState<AccountSuspendedPage> {
  bool _checking = false;

  Future<void> _recheck() async {
    if (_checking) return;
    setState(() => _checking = true);
    final lifted = await ref.read(accountSuspendedProvider.notifier).recheck();
    if (lifted) {
      // 풀렸으면 내 정보를 처음부터 다시 읽어 라우터가 역할에 맞는 첫 화면으로 보내게 한다.
      ref.invalidate(meViewModelProvider);
      return;
    }
    if (!mounted) return;
    setState(() => _checking = false);
    showKeepToast(context, AccountSuspendedPage.stillSuspended);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(top: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              CoraStateView(
                kind: CoraStateKind.empty,
                title: AccountSuspendedPage.title,
                description: AccountSuspendedPage.description,
                actionLabel: AccountSuspendedPage.recheckLabel,
                onAction: () => unawaited(_recheck()),
                secondaryLabel: AccountSuspendedPage.signOutLabel,
                onSecondary: () => unawaited(
                  ref.read(authViewModelProvider.notifier).signOut(),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: KeyedSubtree(
                  key: AccountSuspendedPage.inquiryButtonKey,
                  child: CoraPrimaryButton(
                    label: HelpTexts.inquire,
                    look: CoraPrimaryButtonLook.accent,
                    fitLabel: true,
                    onPressed: () => unawaited(openInquiry(ref, context)),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
