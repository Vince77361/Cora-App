import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/ui/swipe_deck/swipe_physics.dart' show SwipeOutcome;
import '../../../auth/domain/current_user_provider.dart';
import '../../../discovery/domain/discovery_repository.dart';
import '../../../discovery/domain/discovery_target.dart';
import '../../../onboarding/domain/user_role.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../../store_browse/domain/store_browse_repository.dart';
import '../../domain/keep_entry.dart';
import '../../domain/keep_repository.dart';
import '../keep_text.dart';

/// 지금 이 화면을 보는 사람의 역할. 내 정보에서 읽는다(보관함 제목과 프로필 메뉴가 쓴다). 시험이 바꿔 끼운다.
final keepViewerRoleProvider = Provider<UserRole?>(
  (ref) => ref.watch(meViewModelProvider.select((a) => a.value?.role)),
);

/// 보관함 한 탭의 줄들. 탭마다 하나이고 화면을 떠나면 버린다.
class KeepListState {
  const KeepListState({required this.entries, this.busyIds = const {}});

  final List<KeepEntry> entries;

  /// 재협업 메시지나 다음 걸음을 서버에 보내는 중인 줄. 그동안은 그 줄의 버튼을 다시 누르지 못한다.
  final Set<String> busyIds;

  KeepListState copyWith({List<KeepEntry>? entries, Set<String>? busyIds}) =>
      KeepListState(
        entries: entries ?? this.entries,
        busyIds: busyIds ?? this.busyIds,
      );
}

/// 재협업 인사 글 만들기의 결과. 만들었으면 [conversationId]와 [text]가 있고, 못 만들었으면 [failure]가 화면에 보일 문구다.
class GreetingResult {
  const GreetingResult.made({
    required String this.conversationId,
    required String this.text,
  }) : failure = null;
  const GreetingResult.failed(String this.failure)
    : conversationId = null,
      text = null;

  final String? conversationId;
  final String? text;
  final String? failure;

  bool get ok => failure == null;
}

/// 보관함(D5)의 한 탭. Riverpod의 자동 재시도는 끈다(읽기 실패는 화면의 "다시 시도"가 다시 부른다).
final keepListViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<KeepListViewModel, KeepListState, KeepTab>(
      KeepListViewModel.new,
      retry: (_, _) => null,
    );

class KeepListViewModel extends AsyncNotifier<KeepListState> {
  KeepListViewModel(this.tab);

  final KeepTab tab;

  KeepRepository get _repo => ref.read(keepRepositoryProvider);

  @override
  Future<KeepListState> build() async {
    ref.watch(currentUserIdProvider);
    return KeepListState(entries: await _repo.fetch(tab));
  }

  void _setBusy(String id, bool busy) {
    final s = state.value;
    if (s == null) return;
    state = AsyncData(
      s.copyWith(
        busyIds: busy ? {...s.busyIds, id} : ({...s.busyIds}..remove(id)),
      ),
    );
  }

  /// `재협업 메시지 만들기`. 인사 글을 만들 뿐 보내지 않는다. 못 만들면 그 이유 문구를 돌려준다(대화가 닫혔다,
  /// 오늘 한도를 넘었다, 서버 오류).
  Future<GreetingResult> makeGreeting(KeepEntry entry) async {
    final s = state.value;
    if (s == null || s.busyIds.contains(entry.id)) {
      return const GreetingResult.failed(KeepTexts.greetingFailed);
    }
    if (!entry.canMakeGreeting) {
      return const GreetingResult.failed(KeepTexts.closedConversation);
    }
    _setBusy(entry.id, true);
    try {
      final made = await _repo.makeGreeting(entry.id);
      return GreetingResult.made(
        conversationId: made.conversationId,
        text: made.text,
      );
    } on KeepFailure catch (failure) {
      return GreetingResult.failed(switch (failure) {
        KeepFailure(rateLimited: true) => KeepTexts.greetingRateLimited,
        KeepFailure(:final message)
            when failure.conflict &&
                message != null &&
                message.trim().isNotEmpty =>
          message,
        _ => KeepTexts.greetingFailed,
      });
    } catch (_) {
      return const GreetingResult.failed(KeepTexts.greetingFailed);
    } finally {
      if (ref.mounted) _setBusy(entry.id, false);
    }
  }

  /// 서버를 바로 부르는 다음 걸음(`지원하기`, 캠페인에 `관심 보내기`). 결과 문구를 돌려준다. 성공하면 줄을 다시 읽어
  /// 그 걸음이 사라지게 한다. 오퍼 보내기와 크리에이터에게 보내는 관심은 제안 화면을 여는 길이라 여기서 하지 않는다.
  Future<String> sendNextAction(KeepEntry entry) async {
    final action = entry.nextAction;
    final s = state.value;
    if (action == null || s == null || s.busyIds.contains(entry.id)) {
      return KeepTexts.nextActionFailed;
    }
    _setBusy(entry.id, true);
    try {
      switch (action.kind) {
        case NextActionKind.applyStore:
          await ref.read(storeBrowseRepositoryProvider).apply(action.targetId);
          if (ref.mounted) ref.invalidateSelf();
          return KeepTexts.applied;
        case NextActionKind.likeCampaign:
          await ref
              .read(discoveryRepositoryProvider)
              .decide(
                DiscoveryTarget.campaign(action.targetId),
                SwipeOutcome.like,
              );
          if (ref.mounted) ref.invalidateSelf();
          return KeepTexts.likeSent;
        case NextActionKind.sendOffer || NextActionKind.likeCreator:
          return KeepTexts.nextActionFailed;
      }
    } catch (_) {
      return KeepTexts.nextActionFailed;
    } finally {
      if (ref.mounted) _setBusy(entry.id, false);
    }
  }
}
