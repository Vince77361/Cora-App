import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/cora_state_view.dart';
import '../viewmodels/auth_view_model.dart';

/// 운영자가 이용을 정지한 계정이 보는 유일한 화면(공통 모델 19장 "사용자 이용 정지와 해제").
///
/// 라우터가 로그인한 정지 계정의 모든 경로를 이 경로로 돌려보낸다. 시안이 없는 화면이라 기존 상태 카드(F8)의 모양을
/// 그대로 쓴다. 할 수 있는 것은 로그아웃뿐이다. 정지 사유는 사용자에게 보이지 않는다(서버도 내려 주지 않는다).
class AccountSuspendedPage extends ConsumerWidget {
  const AccountSuspendedPage({super.key});

  static const title = '이용이 정지된 계정이에요';
  static const description = '자세한 내용은 고객센터로 문의해 주세요.';
  static const signOutLabel = '로그아웃';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(top: 16),
          child: CoraStateView.empty(
            title: title,
            description: description,
            actionLabel: signOutLabel,
            onAction: () =>
                unawaited(ref.read(authViewModelProvider.notifier).signOut()),
          ),
        ),
      ),
    );
  }
}
