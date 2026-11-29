import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_bottom_nav.dart';
import '../../../../core/ui/cora_logo.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/interest_list_row.dart';
import '../../../../core/ui/interest_tabs.dart';
import '../../../proposals/domain/proposal.dart';
import '../../../proposals/presentation/proposal_text.dart';
import '../../../store_browse/presentation/widgets/creator_bottom_nav.dart';
import '../../domain/creator_interests_repository.dart';
import '../interests_text.dart';
import '../viewmodels/interests_view_model.dart';

/// 크리에이터의 03 저장함(하단 메뉴 `관심`). 캔버스의 세 칸 이름(`저장`·`보낸 관심`·`보낸 제안`)을 그대로 두고 가게
/// 흐름으로 채운다(광고주 통합 1, M18): 저장은 늘 비고, 보낸 관심은 지원한 가게, 보낸 제안은 내가 먼저 보낸 제안(F6)이다.
/// 줄은 사장님 저장함(G2)과 같은 [InterestListRow]다.
class InterestsPage extends ConsumerStatefulWidget {
  const InterestsPage({super.key, this.initialTab = InterestTab.saved});

  final InterestTab initialTab;

  @override
  ConsumerState<InterestsPage> createState() => _InterestsPageState();
}

class _InterestsPageState extends ConsumerState<InterestsPage> {
  InterestsScope get _scope => (tab: widget.initialTab);

  InterestsViewModel get _vm =>
      ref.read(interestsViewModelProvider(_scope).notifier);

  /// 가게 상세(D2)를 연다. 거기서 지원했을 수 있어 돌아오면 목록을 다시 읽는다.
  Future<void> _openStore(AppliedStore store) async {
    await context.push(AppRoutes.creatorStore(store.storeId));
    if (mounted) unawaited(_vm.refresh());
  }

  /// 제안 상세를 연다. 거기서 응답하거나 끝냈을 수 있어 돌아오면 목록을 다시 읽는다.
  Future<void> _openProposal(ProposalRow row) async {
    await context.push(AppRoutes.creatorProposal(row.offerId));
    if (mounted) unawaited(_vm.refresh());
  }

  Widget _empty(InterestTab tab) => switch (tab) {
    InterestTab.saved => const CoraStateView.empty(
      title: InterestsTexts.emptySavedTitle,
      description: InterestsTexts.emptySavedBody,
    ),
    InterestTab.sent => const CoraStateView.empty(
      title: InterestsTexts.emptySentTitle,
      description: InterestsTexts.emptySentBody,
    ),
    InterestTab.proposals => const CoraStateView.empty(
      title: InterestsTexts.emptyProposalsTitle,
      description: InterestsTexts.emptyProposalsBody,
    ),
  };

  List<Widget> _rows(InterestsState state) => switch (state.tab) {
    InterestTab.saved => const [],
    InterestTab.sent => [
      for (final s in state.applied)
        InterestListRow(
          key: ValueKey('applied-${s.storeId}'),
          name: s.name,
          photoUrl: s.photoUrl,
          meta: '',
          actionLabel: InterestsTexts.waitingButton,
          onAction: () => _openStore(s),
          onTap: () => _openStore(s),
        ),
    ],
    InterestTab.proposals => [
      for (final row in state.proposals)
        InterestListRow(
          key: ValueKey('proposal-${row.offerId}'),
          name: row.name,
          photoUrl: row.photoUrl,
          meta: rowSubtitle(row),
          actionLabel: row.group == ProposalGroup.myTurn
              ? InterestsTexts.respond
              : InterestsTexts.waitingButton,
          actionHot: row.group == ProposalGroup.myTurn,
          onAction: () => _openProposal(row),
          onTap: () => _openProposal(row),
        ),
    ],
  };

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(interestsViewModelProvider(_scope));
    final state = async.value;
    final c = context.colors;

    final Widget body;
    if (state == null) {
      body = Padding(
        padding: const EdgeInsets.only(top: 16),
        child: async.hasError
            ? CoraStateView.loadFailed(
                title: InterestsTexts.loadFailedTitle,
                onRetry: _vm.reload,
              )
            : const CoraStateView.loading(),
      );
    } else if (state.count(state.tab) == 0) {
      body = Padding(
        padding: const EdgeInsets.only(top: 16),
        child: _empty(state.tab),
      );
    } else {
      body = ListView(
        // 하단 메뉴 밑으로 마지막 줄이 가려지지 않게 한다.
        padding: const EdgeInsets.fromLTRB(8, 10, 8, 120),
        children: _rows(state),
      );
    }

    return Scaffold(
      body: Stack(
        children: [
          Positioned.fill(
            child: SafeArea(
              bottom: false,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const _Header(),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: 4,
                      children: [
                        Semantics(
                          header: true,
                          child: Text(
                            InterestsTexts.title,
                            style: CoraTextStyles.title.copyWith(
                              letterSpacing: -0.78,
                              height: 1.448,
                              color: c.text,
                            ),
                          ),
                        ),
                        Text(
                          InterestsTexts.creatorDescription,
                          style: CoraTextStyles.meta.copyWith(
                            color: c.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (state != null)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                      child: InterestTabs(
                        semanticLabel: InterestsTexts.tabListLabel,
                        labels: [
                          InterestsTexts.tabSaved(
                            state.count(InterestTab.saved),
                          ),
                          InterestsTexts.tabSent(state.count(InterestTab.sent)),
                          InterestsTexts.tabProposals(
                            state.count(InterestTab.proposals),
                          ),
                        ],
                        selected: InterestTab.values.indexOf(state.tab),
                        onChanged: (i) => _vm.selectTab(InterestTab.values[i]),
                      ),
                    ),
                  Expanded(child: body),
                ],
              ),
            ),
          ),
          const Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: CreatorBottomNav(currentIndex: CoraCreatorNavItems.likes),
          ),
        ],
      ),
    );
  }
}

/// 머리(캔버스 Likes): 안쪽 위 14·아래 10·좌우 16. 왼쪽 로고, 오른쪽 관점 알약(`surface` 바탕, 12/500).
class _Header extends StatelessWidget {
  const _Header();

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          const CoraLogo(size: 26),
          DecoratedBox(
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Text(
                InterestsTexts.creatorPill,
                style: CoraTextStyles.caption.copyWith(color: c.text),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
