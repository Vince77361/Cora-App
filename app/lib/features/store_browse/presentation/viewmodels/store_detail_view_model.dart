import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/push/push_permission_prompter.dart';
import '../../domain/store_browse_repository.dart';
import '../../domain/store_detail.dart';
import 'my_region.dart';

/// D2 가게 상세. 가게마다 하나씩 만들고, 화면을 떠나면 버린다.
final storeDetailViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<StoreDetailViewModel, StoreDetailState, String>(
      StoreDetailViewModel.new,
      retry: (_, _) => null,
    );

/// D2 아래에 잠깐 떠 있는 안내(예: 역제안을 보낸 뒤 `제안을 보냈어요.`). 가게마다 따로 두지 않는다 — 안내를
/// 띄운 직후 D2로 돌아오는 가게는 하나뿐이다. 사장님 홈의 안내(`storeHomeNoticeProvider`)와 같은 방식이다.
final storeDetailNoticeProvider = NotifierProvider<StoreDetailNotice, String?>(
  StoreDetailNotice.new,
);

class StoreDetailNotice extends Notifier<String?> {
  @override
  String? build() => null;

  void show(String message) => state = message;

  void clear() => state = null;
}

class StoreDetailState {
  const StoreDetailState({
    required this.detail,
    this.mySido,
    this.busy = false,
    this.failed = false,
  });

  final StoreDetail detail;
  final String? mySido;

  /// 지원이나 취소를 서버에 보내는 중. 그동안은 버튼을 다시 누르지 못한다.
  final bool busy;

  /// 방금 지원이나 취소가 실패했다(409가 아닌 실패).
  final bool failed;

  bool get inOtherProvince =>
      mySido != null &&
      detail.summary.regionSido != null &&
      detail.summary.regionSido != mySido;

  StoreDetailState copyWith({StoreDetail? detail, bool? busy, bool? failed}) =>
      StoreDetailState(
        detail: detail ?? this.detail,
        mySido: mySido,
        busy: busy ?? this.busy,
        failed: failed ?? this.failed,
      );
}

class StoreDetailViewModel extends AsyncNotifier<StoreDetailState> {
  StoreDetailViewModel(this.storeId);

  final String storeId;

  @override
  Future<StoreDetailState> build() async {
    final results = await Future.wait([
      ref.read(storeBrowseRepositoryProvider).fetchDetail(storeId),
      fetchMySido(ref),
    ]);
    return StoreDetailState(
      detail: results[0]! as StoreDetail,
      mySido: results[1] as String?,
    );
  }

  /// [pitch]는 `이 가게라면 이렇게 찍겠다` 한 줄. 공백만이면 보내지 않는다.
  Future<void> apply({String? pitch}) async {
    final trimmed = pitch?.trim();
    final applied = await _change(
      () => ref
          .read(storeBrowseRepositoryProvider)
          .apply(
            storeId,
            pitch: trimmed == null || trimmed.isEmpty ? null : trimmed,
          ),
      MyApplicationStatus.applied,
    );
    // 지원이 들어간 직후가 알림 권한을 물을 첫 의미 있는 순간이다(사장님의 답이 오면 알려 준다). 결과를 기다리지 않는다.
    if (applied && ref.mounted) {
      unawaited(
        ref
            .read(pushPermissionPrompterProvider)
            .askAt(PushAskMoment.firstApplication),
      );
    }
  }

  Future<void> cancelApplication() async {
    await _change(
      () => ref.read(storeBrowseRepositoryProvider).cancelApplication(storeId),
      MyApplicationStatus.none,
    );
  }

  /// 바꾸기를 마쳤으면 true. 실패하거나 서버 상태로 맞췄거나 이미 진행 중이면 false.
  Future<bool> _change(
    Future<void> Function() call,
    MyApplicationStatus next,
  ) async {
    final current = state.value;
    if (current == null || current.busy) return false;
    state = AsyncData(current.copyWith(busy: true, failed: false));
    try {
      await call();
      if (!ref.mounted) return false;
      state = AsyncData(
        current.copyWith(
          detail: current.detail.withStatus(next),
          busy: false,
          // current는 시작하기 전 상태라 지난 실패가 남아 있다. 성공했는데 실패 토스트가 다시 뜨지 않게 내린다.
          failed: false,
        ),
      );
      return true;
    } on StoreBrowseFailure catch (error) {
      if (!ref.mounted) return false;
      if (error.conflict) {
        // 그사이 지원 상태가 바뀌었다(예: 사장님이 오퍼를 보냈다). 서버의 지금 상태로 맞춘다.
        await _reload(current);
        return false;
      }
      state = AsyncData(current.copyWith(busy: false, failed: true));
      return false;
    } catch (_) {
      if (!ref.mounted) return false;
      state = AsyncData(current.copyWith(busy: false, failed: true));
      return false;
    }
  }

  Future<void> _reload(StoreDetailState current) async {
    try {
      final detail = await ref
          .read(storeBrowseRepositoryProvider)
          .fetchDetail(storeId);
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(detail: detail, busy: false, failed: false),
      );
    } catch (_) {
      if (!ref.mounted) return;
      state = AsyncData(current.copyWith(busy: false, failed: true));
    }
  }
}
