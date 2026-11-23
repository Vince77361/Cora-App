import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/naver_place.dart';
import '../../domain/store_repository.dart';
import '../../domain/store_repository_provider.dart';
import 'my_store_view_model.dart';

/// 네이버에서 내 가게 찾기(N1~N4)의 상태. 화면을 떠나면 입력과 결과도 버린다.
final storeNaverSearchViewModelProvider =
    AsyncNotifierProvider.autoDispose<
      StoreNaverSearchViewModel,
      StoreNaverSearchState
    >(StoreNaverSearchViewModel.new, retry: (_, _) => null);

/// 찾기나 만들기가 막힌 이유.
enum StoreNaverProblem {
  /// 네이버에 닿지 못했다(서버가 네이버를 부르지 못한 경우 포함). 입력은 그대로 남는다.
  unreachable,

  /// 요청이 너무 많다(429: 분당·하루 한도). 문구는 [unreachable]과 같다(설계 4.5).
  rateLimited,

  /// 고른 가게를 다른 계정이 이미 공개했다(N4 시트).
  placeTaken,

  /// 고른 후보가 그사이 검색 결과에서 사라졌다(404). 결과를 비우고 다시 찾게 한다.
  notFound,

  /// 이미 공개한 내 가게는 다시 만들 수 없다(409, [placeTaken]이 아닌 것).
  alreadyPublished,

  /// 그 밖의 만들기 실패.
  failed,
}

class StoreNaverSearchState {
  const StoreNaverSearchState({
    this.name = '',
    this.area = '',
    this.results,
    this.searching = false,
    this.creating = false,
    this.selectedKey,
    this.problem,
    this.lastQuery,
    this.createdKey,
  });

  final String name;
  final String area;

  /// 찾은 후보(최대 5곳). null은 아직 찾지 않은 것(입력 화면), 빈 목록은 못 찾은 것(N3)이다.
  final List<NaverPlace>? results;
  final bool searching;
  final bool creating;

  /// 고른 후보의 키. 처음에는 비어 있다(잘못 고른 채 넘어가지 않게).
  final String? selectedKey;
  final StoreNaverProblem? problem;

  /// [results]를 찾을 때 서버에 보낸 값. 만들 때도 입력칸이 아니라 이 값을 보낸다(찾은 뒤에 입력을
  /// 고쳐도 서버가 같은 검색으로 키를 다시 찾을 수 있게).
  final ({String name, String? area})? lastQuery;

  /// 방금 서버에 만든 후보의 키. 같은 후보로 다시 만들기를 누르면 서버를 부르지 않는다(서버는 등록 중
  /// 가게를 덮어써서, 다음 화면에서 고친 사진·영업시간이 사라진다). 다시 찾거나 다른 후보를 고르면 지운다.
  final String? createdKey;

  bool get canSearch => name.trim().isNotEmpty && !searching && !creating;

  bool get canCreate => selectedKey != null && !creating && !searching;

  /// 찾았지만 한 곳도 없다.
  bool get isEmpty => results != null && results!.isEmpty;

  /// 공백·대소문자를 뺀 이름이 같은 후보가 가장 많은 묶음의 수. 2 이상이면 지점 안내 문구를 보인다.
  int get sameNameCount {
    final found = results;
    if (found == null || found.isEmpty) return 0;
    final counts = <String, int>{};
    for (final place in found) {
      // 실제 응답의 이름에는 지점 꼬리가 붙어 있으니 뗀 이름으로 센다.
      final key = place.baseName.replaceAll(RegExp(r'\s+'), '').toLowerCase();
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts.values.reduce((a, b) => a > b ? a : b);
  }

  StoreNaverSearchState copyWith({
    String? name,
    String? area,
    List<NaverPlace>? Function()? results,
    bool? searching,
    bool? creating,
    String? Function()? selectedKey,
    StoreNaverProblem? Function()? problem,
    ({String name, String? area})? Function()? lastQuery,
    String? Function()? createdKey,
  }) => StoreNaverSearchState(
    name: name ?? this.name,
    area: area ?? this.area,
    results: results == null ? this.results : results(),
    searching: searching ?? this.searching,
    creating: creating ?? this.creating,
    selectedKey: selectedKey == null ? this.selectedKey : selectedKey(),
    problem: problem == null ? this.problem : problem(),
    lastQuery: lastQuery == null ? this.lastQuery : lastQuery(),
    createdKey: createdKey == null ? this.createdKey : createdKey(),
  );
}

class StoreNaverSearchViewModel extends AsyncNotifier<StoreNaverSearchState> {
  @override
  Future<StoreNaverSearchState> build() async => const StoreNaverSearchState();

  void setName(String text) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(name: text, problem: () => null));
  }

  void setArea(String text) {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(area: text, problem: () => null));
  }

  /// 입력으로 네이버에서 찾는다. 성공하면 결과를 채우고 고른 후보를 비운다. 실패하면 입력과 이전 결과를
  /// 그대로 두고 [StoreNaverSearchState.problem]이 켜진다.
  Future<void> search() async {
    final current = state.value;
    if (current == null || !current.canSearch) return;
    final name = current.name.trim();
    final area = current.area.trim();
    final query = (name: name, area: area.isEmpty ? null : area);
    state = AsyncData(current.copyWith(searching: true, problem: () => null));
    try {
      final found = await ref
          .read(storeRepositoryProvider)
          .searchNaverPlaces(name, area: query.area);
      if (!ref.mounted) return;
      state = AsyncData(
        state.requireValue.copyWith(
          searching: false,
          results: () => found,
          selectedKey: () => null,
          lastQuery: () => query,
          createdKey: () => null,
        ),
      );
    } on StoreFailure catch (error) {
      if (!ref.mounted) return;
      state = AsyncData(
        state.requireValue.copyWith(
          searching: false,
          problem: () => error.isRateLimited
              ? StoreNaverProblem.rateLimited
              : StoreNaverProblem.unreachable,
        ),
      );
    }
  }

  /// 후보 하나를 고른다. 결과에 없는 키는 무시한다. 만드는 중이거나 찾는 중이면 무시한다(보낸 키와 화면의
  /// 체크가 어긋나지 않게).
  void select(String placeKey) {
    final current = state.value;
    final found = current?.results;
    if (current == null ||
        current.creating ||
        current.searching ||
        found == null ||
        !found.any((p) => p.placeKey == placeKey)) {
      return;
    }
    state = AsyncData(
      current.copyWith(
        selectedKey: () => placeKey,
        problem: () => null,
        // 다른 후보를 고르면 방금 만든 가게의 기억을 지운다.
        createdKey: () =>
            placeKey == current.createdKey ? current.createdKey : null,
      ),
    );
  }

  /// 고른 후보로 등록 중인 가게를 만든다. 성공하면 true.
  ///
  /// 실패 종류별로: 다른 계정이 이미 공개했으면 [StoreNaverProblem.placeTaken]이고 결과는 그대로
  /// 남는다. 후보가 사라졌으면(404) 결과를 비우고 [StoreNaverProblem.notFound]다.
  Future<bool> create() async {
    final current = state.value;
    final key = current?.selectedKey;
    final query = current?.lastQuery;
    if (current == null || key == null || query == null || !current.canCreate) {
      return false;
    }
    // 방금 만든 후보를 다시 고른 것이면 서버를 부르지 않고 그 가게로 간다.
    if (key == current.createdKey) return true;
    state = AsyncData(current.copyWith(creating: true, problem: () => null));
    try {
      await ref
          .read(myStoreViewModelProvider.notifier)
          .createFromNaver(name: query.name, area: query.area, placeKey: key);
      if (ref.mounted) {
        state = AsyncData(
          state.requireValue.copyWith(creating: false, createdKey: () => key),
        );
      }
      return true;
    } on StoreFailure catch (error) {
      if (!ref.mounted) return false;
      // PLACE_TAKEN은 409라 isConflict도 참이다. 먼저 가려야 이미 공개한 내 가게와 섞이지 않는다.
      final problem = error.isPlaceTaken
          ? StoreNaverProblem.placeTaken
          : error.isNotFound
          ? StoreNaverProblem.notFound
          : error.isRateLimited
          ? StoreNaverProblem.rateLimited
          : error.isConflict
          ? StoreNaverProblem.alreadyPublished
          : StoreNaverProblem.failed;
      final base = state.requireValue.copyWith(
        creating: false,
        problem: () => problem,
      );
      state = AsyncData(
        problem == StoreNaverProblem.notFound
            ? base.copyWith(
                results: () => null,
                selectedKey: () => null,
                createdKey: () => null,
              )
            : base,
      );
      return false;
    }
  }

  /// 안내(시트)를 닫는다.
  void clearProblem() {
    final current = state.value;
    if (current == null) return;
    state = AsyncData(current.copyWith(problem: () => null));
  }

  /// 입력 화면으로 돌아간다. 쓰던 이름과 동네는 남는다. 만드는 중이거나 찾는 중이면 무시한다(진행 중인
  /// 요청이 끝났을 때 화면이 이미 다른 단계라 어긋나지 않게).
  void reset() {
    final current = state.value;
    if (current == null || current.creating || current.searching) return;
    state = AsyncData(
      current.copyWith(
        results: () => null,
        selectedKey: () => null,
        problem: () => null,
        lastQuery: () => null,
        createdKey: () => null,
      ),
    );
  }
}
