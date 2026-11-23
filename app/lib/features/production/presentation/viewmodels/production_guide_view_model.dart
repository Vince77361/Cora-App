import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../collaboration/presentation/collaboration_text.dart'
    show actionFailedMessage;
import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../collaboration/presentation/viewmodels/collaboration_view_model.dart';
import '../../domain/production_guide.dart';
import '../../domain/production_repository.dart';
import '../production_text.dart';

/// 장면은 최대 다섯 개까지 더할 수 있다(설계 13).
const maxGuideScenes = 5;

/// 화면 안에서 고치는 장면 하나. [id]는 이름이나 자리가 바뀌어도 따라다녀서, 순서를 바꿔도 입력 칸이 그 장면을
/// 따라간다.
class SceneDraft {
  const SceneDraft({required this.id, required this.name});

  final int id;
  final String name;

  SceneDraft withName(String name) => SceneDraft(id: id, name: name);
}

class ProductionGuideState {
  const ProductionGuideState({
    required this.guide,
    required this.scenes,
    this.busy = false,
    this.notice,
  });

  final ProductionGuide guide;

  /// 지금 화면에서 고치는 장면 흐름(작업본). 저장하기 전까지는 서버의 [ProductionGuide.scenes]와 다를 수 있다.
  final List<SceneDraft> scenes;

  /// 저장·검토 요청·방향 수정 요청을 서버에 보내는 중. 그동안은 다시 누르지 못한다.
  final bool busy;

  /// 화면에 보일 안내(저장·요청 결과, 서버 문구 또는 일반 실패 문구).
  final String? notice;

  bool get canAddScene =>
      guide.canEdit && !busy && scenes.length < maxGuideScenes;

  bool get canRemoveScene => guide.canEdit && !busy && scenes.length > 1;

  /// 저장과 검토 요청을 보낼 수 있다: 고칠 수 있고, 이름이 모두 차 있다(서버는 1~20자만 받는다).
  bool get canSubmit =>
      guide.canEdit &&
      !busy &&
      scenes.isNotEmpty &&
      scenes.every((s) => s.name.trim().isNotEmpty);

  List<String> get sceneNames => [for (final s in scenes) s.name.trim()];

  ProductionGuideState copyWith({
    ProductionGuide? guide,
    List<SceneDraft>? scenes,
    bool? busy,
    String? notice,
    bool clearNotice = false,
  }) => ProductionGuideState(
    guide: guide ?? this.guide,
    scenes: scenes ?? this.scenes,
    busy: busy ?? this.busy,
    notice: clearNotice ? null : (notice ?? this.notice),
  );
}

/// 13 기획 가이드의 상태. 협업마다 하나이고 화면을 떠나면 버린다.
///
/// Riverpod의 자동 재시도는 끈다(읽기 실패는 화면의 "다시 시도"가 다시 부른다).
final productionGuideViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<ProductionGuideViewModel, ProductionGuideState, String>(
      ProductionGuideViewModel.new,
      retry: (_, _) => null,
    );

class ProductionGuideViewModel extends AsyncNotifier<ProductionGuideState> {
  ProductionGuideViewModel(this.collaborationId);

  final String collaborationId;

  int _nextId = 0;

  ProductionRepository get _repo => ref.read(productionRepositoryProvider);

  @override
  Future<ProductionGuideState> build() async {
    ref.watch(currentUserIdProvider);
    final guide = await _repo.fetchGuide(collaborationId);
    return ProductionGuideState(guide: guide, scenes: _draftsOf(guide.scenes));
  }

  List<SceneDraft> _draftsOf(List<String> names) => [
    for (final name in names) SceneDraft(id: _nextId++, name: name),
  ];

  /// 고칠 수 있을 때만 [change]를 적용한다. 고치면 이전 안내(`저장했어요`)는 낡으므로 치운다.
  void _edit(List<SceneDraft> Function(ProductionGuideState s) change) {
    final s = state.value;
    if (s == null || !s.guide.canEdit || s.busy) return;
    state = AsyncData(s.copyWith(scenes: change(s), clearNotice: true));
  }

  void renameScene(int index, String name) => _edit((s) {
    if (index < 0 || index >= s.scenes.length) return s.scenes;
    return [...s.scenes]..[index] = s.scenes[index].withName(name);
  });

  /// [from]에 있는 장면을 [to] 자리로 옮긴다(끌어서 순서 바꾸기).
  void moveScene(int from, int to) => _edit((s) {
    final n = s.scenes.length;
    if (from < 0 || from >= n || to < 0 || to >= n || from == to) {
      return s.scenes;
    }
    final next = [...s.scenes];
    next.insert(to, next.removeAt(from));
    return next;
  });

  void addScene() => _edit((s) {
    if (s.scenes.length >= maxGuideScenes) return s.scenes;
    return [
      ...s.scenes,
      SceneDraft(
        id: _nextId++,
        name: GuideTexts.newSceneName(s.scenes.length + 1),
      ),
    ];
  });

  void removeScene(int index) => _edit((s) {
    if (s.scenes.length <= 1 || index < 0 || index >= s.scenes.length) {
      return s.scenes;
    }
    return [...s.scenes]..removeAt(index);
  });

  /// `나만 보는 초안 저장`. 성공하면 true. 단계도 알림도 바뀌지 않으므로 협업을 다시 읽지 않는다.
  Future<bool> saveDraft() => _send(
    (s) => _repo.saveGuideDraft(collaborationId, s.sceneNames),
    GuideTexts.draftSaved,
    changesCollaboration: false,
  );

  /// `브랜드에 검토 요청`. 성공하면 true. 협업이 `GUIDED`로 올라가므로 협업을 다시 읽게 한다.
  Future<bool> requestReview() => _send(
    (s) => _repo.requestGuideReview(collaborationId, s.sceneNames),
    GuideTexts.reviewRequested,
    changesCollaboration: true,
  );

  /// 브랜드의 `방향 수정 요청`. 성공하면 true.
  Future<bool> requestRevision() async {
    final s = state.value;
    if (s == null || s.busy || !s.guide.canRequestRevision) return false;
    return _run(
      s,
      () => _repo.requestRevision(collaborationId),
      GuideTexts.revisionRequested,
      changesCollaboration: true,
      keepLocalScenes: false,
    );
  }

  Future<bool> _send(
    Future<ProductionGuide> Function(ProductionGuideState s) call,
    String done, {
    required bool changesCollaboration,
  }) async {
    final s = state.value;
    if (s == null || !s.canSubmit) return false;
    return _run(
      s,
      () => call(s),
      done,
      changesCollaboration: changesCollaboration,
      keepLocalScenes: true,
    );
  }

  Future<bool> _run(
    ProductionGuideState from,
    Future<ProductionGuide> Function() call,
    String done, {
    required bool changesCollaboration,
    required bool keepLocalScenes,
  }) async {
    state = AsyncData(from.copyWith(busy: true, clearNotice: true));
    try {
      final next = await call();
      if (!ref.mounted) return true;
      final current = state.value ?? from;
      state = AsyncData(
        current.copyWith(
          guide: next,
          // 보낸 이름은 앞뒤 공백을 뗀 것이라 입력 칸도 그대로 맞춘다.
          scenes: keepLocalScenes
              ? [for (final s in current.scenes) s.withName(s.name.trim())]
              : current.scenes,
          busy: false,
          notice: done,
        ),
      );
      if (changesCollaboration) {
        ref.invalidate(collaborationViewModelProvider(collaborationId));
        ref.invalidate(collaborationListViewModelProvider);
      }
      return true;
    } catch (error) {
      if (!ref.mounted) return false;
      final text = switch (error) {
        ProductionFailure(:final message)
            when message != null && message.trim().isNotEmpty =>
          message,
        _ => actionFailedMessage,
      };
      final current = state.value ?? from;
      state = AsyncData(current.copyWith(busy: false, notice: text));
      // 409(그사이 바뀜: 이미 검토 요청했거나 요청을 받을 수 없음)면 최신 상태로 맞춰 버튼이 낡지 않게 한다.
      if (error is ProductionFailure && error.conflict) {
        await _refreshGuideQuietly();
      }
      return false;
    }
  }

  /// 최신 가이드를 읽어 버튼이 낡지 않게 맞춘다. 고치던 장면은 그대로 둔다. 못 읽어도 안내는 이미 떠 있다.
  Future<void> _refreshGuideQuietly() async {
    try {
      final fresh = await _repo.fetchGuide(collaborationId);
      final current = state.value;
      if (!ref.mounted || current == null) return;
      state = AsyncData(current.copyWith(guide: fresh));
    } catch (_) {
      // 못 읽어도 안내는 이미 떠 있다.
    }
  }
}
