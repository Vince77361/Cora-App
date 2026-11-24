import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/navigation/app_routes.dart';
import '../../interests/presentation/reward_proposal_entry.dart';
import '../../offers/presentation/pages/send_offer_page.dart';
import '../../store_home/domain/applicant.dart';

/// 받는 사람이 채워진 제안 화면을 연다. 회고의 `새 제안 만들기`와 보관함의 다음 걸음이 함께 쓴다. 회고의 값(가능한 날,
/// 희망 제작비, 고른 항목)은 어느 화면에도 넘기지 않는다.
///
/// 열린 화면이 닫힐 때까지 기다린다. 화면을 만든 쪽이 닫힌 뒤에 할 일(회고 화면 닫기, 보관함 다시 읽기)을 정한다.
abstract class ProposalLauncher {
  /// 사장님이 크리에이터 [creatorId]에게 오퍼를 보낸다(보상·예산 설정, F1).
  Future<void> openOffer(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  });

  /// 브랜드가 크리에이터 [creatorId]에게 관심과 함께 제안을 보낸다(보상·예산 설정, F1).
  Future<void> openBrandProposal(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  });

  /// 크리에이터가 가게 [storeId]에 내 방식으로 제안한다(F6).
  Future<void> openStoreProposal(
    BuildContext context, {
    required String storeId,
  });
}

/// 실제 화면을 여는 구현. 사장님과 크리에이터는 라우트를, 브랜드는 04·05가 쓰는 흐름 한 곳을 연다.
class RouteProposalLauncher implements ProposalLauncher {
  const RouteProposalLauncher();

  @override
  Future<void> openOffer(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  }) => context.push<void>(
    AppRoutes.storeOfferNew(creatorId),
    extra: SendOfferArgs(
      creator: CreatorSummary(
        userId: creatorId,
        displayName: creatorName,
        photoUrl: photoUrl,
      ),
    ),
  );

  @override
  Future<void> openBrandProposal(
    BuildContext context, {
    required String creatorId,
    required String creatorName,
    String? photoUrl,
  }) async {
    await openRewardProposal(
      context,
      BeforeMatch(
        creatorId,
        recipientName: creatorName,
        recipientPhotoUrl: photoUrl,
      ),
    );
  }

  @override
  Future<void> openStoreProposal(
    BuildContext context, {
    required String storeId,
  }) => context.push<void>(AppRoutes.creatorStoreProposal(storeId));
}

/// 기본값은 실제 화면을 여는 구현이다. 테스트가 연 곳을 기록하는 가짜로 바꿔 끼운다.
final proposalLauncherProvider = Provider<ProposalLauncher>(
  (ref) => const RouteProposalLauncher(),
);
