import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../account_deletion_text.dart';

/// `회원 탈퇴` 줄. 설정(E4) 맨 아래의 `회원 탈퇴`와 같은 문구·모양(13, 보조 글자색, 안쪽 10·14)이고 같은 탈퇴 확인
/// 화면으로 `push`한다. 동의 화면과 역할 고르기 화면에도 둔다. 그 두 상태의 사용자는 설정에 갈 수 없는데 탈퇴할 권리는
/// 있어서다(공통 모델 20장). 서버의 `DELETE /me`는 동의·역할 없이도 열려 있다.
class WithdrawLink extends StatelessWidget {
  const WithdrawLink({super.key});

  @visibleForTesting
  static const linkKey = ValueKey<String>('WithdrawLink');

  @override
  Widget build(BuildContext context) {
    void open() => context.push(AppRoutes.accountDeletion);
    return Center(
      child: Semantics(
        container: true,
        button: true,
        label: AccountDeletionText.title,
        onTap: open,
        child: ExcludeSemantics(
          child: CoraPressable(
            onTap: open,
            child: Padding(
              key: linkKey,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Text(
                AccountDeletionText.title,
                style: CoraTextStyles.meta.copyWith(
                  color: context.colors.textSecondary,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
