import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/accounts/account_switch_sheet.dart';
import '../../../../core/accounts/account_texts.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_step_header.dart';
import '../../../auth/domain/auth_repository_provider.dart';
import '../../../onboarding/domain/user_role.dart';
import '../keep_text.dart';
import '../viewmodels/keep_list_view_model.dart' show keepViewerRoleProvider;

/// 브랜드·크리에이터 하단 메뉴 `프로필`이 여는 메뉴(캔버스 밖). 프로필 화면 자체는 뒤 계획의 몫이라 지금은 줄 몇 개뿐이다:
/// `보관함`, 크리에이터의 `대표 게시물`, 설정(E4)을 여는 `설정`, 계정을 바꿔 가며 확인할 `역할 다시 고르기`, `계정 전환`, `로그아웃`. 프로필 화면이 생기면 이 줄들을
/// 그 화면으로 옮긴다.
class ProfileMenuPage extends ConsumerWidget {
  const ProfileMenuPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final role = ref.watch(keepViewerRoleProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: CoraStepHeader.rowHeight,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: CoraBackButton(
                    onPressed: () => context.canPop()
                        ? context.pop()
                        : context.go(AppRoutes.splash),
                  ),
                ),
              ),
            ),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(8, 4, 8, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                      child: Semantics(
                        header: true,
                        child: Text(
                          KeepTexts.profileTitle,
                          style: CoraTextStyles.title.copyWith(color: c.text),
                        ),
                      ),
                    ),
                    if (role == UserRole.creator)
                      _Row(
                        label: KeepTexts.profileFeaturedRow,
                        onTap: () =>
                            context.push(AppRoutes.creatorFeaturedPosts),
                      ),
                    _Row(
                      label: KeepTexts.profileKeepRow,
                      onTap: () => context.push(AppRoutes.keep),
                    ),
                    _Row(
                      label: KeepTexts.profileSettingsRow,
                      onTap: () => context.push(AppRoutes.settings),
                    ),
                    _Row(
                      label: KeepTexts.profileRoleRow,
                      onTap: () => context.go(AppRoutes.role),
                    ),
                    _Row(
                      label: AccountTexts.switchTitle,
                      onTap: () => showAccountSwitchSheet(context, ref),
                    ),
                    _Row(
                      label: KeepTexts.profileSignOutRow,
                      onTap: () => ref.read(authRepositoryProvider).signOut(),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  label,
                  style: CoraTextStyles.buttonMedium.copyWith(color: c.text),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
