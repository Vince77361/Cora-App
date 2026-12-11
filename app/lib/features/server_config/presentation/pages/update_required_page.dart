import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/cora_state_view.dart';
import '../../../collaboration/presentation/link_launcher.dart';
import '../viewmodels/update_required_view_model.dart';

/// 지원하는 최소 버전보다 낮은 앱이 보는 유일한 화면(설계: 출시 설계 4장 "강제 업데이트 안내").
///
/// 라우터가 모든 경로를 이 경로로 돌려보내므로 로그인·동의·홈 어디에도 가지 못한다. 시안이 없는 화면이라
/// 기존 상태 카드(F8)의 모양을 그대로 쓴다. 스토어 주소가 있을 때만 단추가 나온다.
class UpdateRequiredPage extends ConsumerWidget {
  const UpdateRequiredPage({super.key});

  static const title = '업데이트가 필요해요';
  static const description = '새 버전에서 계속 쓸 수 있어요.';
  static const updateLabel = '업데이트하기';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final storeUrl = ref.watch(updateRequirementProvider)?.storeUrl;
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(top: 16),
          child: CoraStateView.empty(
            title: title,
            description: description,
            actionLabel: storeUrl == null ? null : updateLabel,
            onAction: storeUrl == null
                ? null
                : () => ref.read(externalLinkLauncherProvider).open(storeUrl),
          ),
        ),
      ),
    );
  }
}
