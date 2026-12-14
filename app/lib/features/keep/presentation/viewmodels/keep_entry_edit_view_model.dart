import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/keep_entry.dart';
import '../../domain/keep_repository.dart';
import '../keep_text.dart';
import 'keep_list_view_model.dart';

/// 서버가 받는 희망 제작비의 범위와 눈금(원).
const keepFeeMin = 10000;
const keepFeeMax = 10000000;
const keepFeeStep = 10000;

/// 편집 시트가 처음 보여 줄 값. 줄의 값 그대로이고, 같은 값이면 같은 시트다(레코드 비교).
typedef KeepEditKey = ({String id, DateTime? availableFrom, int? hopeFee});

KeepEditKey keepEditKeyOf(KeepEntry entry) =>
    (id: entry.id, availableFrom: entry.availableFrom, hopeFee: entry.hopeFee);

class KeepEntryEditState {
  const KeepEntryEditState({
    this.availableFrom,
    this.feeText = '',
    this.busy = false,
    this.error,
    this.failure,
  });

  final DateTime? availableFrom;

  /// 입력 칸의 글(원 단위 숫자). 비어 있으면 값이 없다.
  final String feeText;
  final bool busy;

  /// 입력 검증 문구(희망 제작비 범위). 입력칸 옆에 그대로 보인다.
  final String? error;

  /// 저장 요청이 실패한 이유(서버 문구 또는 기본 문구). 시트가 토스트로 띄운다.
  final String? failure;

  KeepEntryEditState copyWith({
    DateTime? availableFrom,
    bool clearAvailableFrom = false,
    String? feeText,
    bool? busy,
    String? error,
    String? failure,
    bool clearError = false,
  }) => KeepEntryEditState(
    availableFrom: clearAvailableFrom
        ? null
        : (availableFrom ?? this.availableFrom),
    feeText: feeText ?? this.feeText,
    busy: busy ?? this.busy,
    error: clearError ? null : (error ?? this.error),
    failure: clearError ? null : (failure ?? this.failure),
  );
}

/// 보관함 줄의 `가능한 날`과 `희망 제작비`를 고치는 시트의 상태. 줄을 떠나면 버린다.
final keepEntryEditViewModelProvider = NotifierProvider.autoDispose
    .family<KeepEntryEditViewModel, KeepEntryEditState, KeepEditKey>(
      KeepEntryEditViewModel.new,
    );

class KeepEntryEditViewModel extends Notifier<KeepEntryEditState> {
  KeepEntryEditViewModel(this.key);

  final KeepEditKey key;

  @override
  KeepEntryEditState build() => KeepEntryEditState(
    availableFrom: key.availableFrom,
    feeText: key.hopeFee?.toString() ?? '',
  );

  void setAvailableFrom(DateTime? date) {
    if (state.busy) return;
    state = date == null
        ? state.copyWith(clearAvailableFrom: true, clearError: true)
        : state.copyWith(
            availableFrom: DateTime(date.year, date.month, date.day),
            clearError: true,
          );
  }

  void setFeeText(String text) {
    if (state.busy) return;
    state = state.copyWith(feeText: text, clearError: true);
  }

  /// 입력 칸의 글을 희망 제작비로 읽는다. 비어 있으면 값이 없고(`null`), 범위·눈금에 맞지 않으면 [FormatException]이다.
  int? _parsedFee() {
    final text = state.feeText.trim();
    if (text.isEmpty) return null;
    final fee = int.tryParse(text);
    if (fee == null ||
        fee < keepFeeMin ||
        fee > keepFeeMax ||
        fee % keepFeeStep != 0) {
      throw const FormatException();
    }
    return fee;
  }

  /// 저장한다. 저장했으면 서버가 돌려준 줄이다. 값이 틀리면 null이며 [KeepEntryEditState.error]에, 저장하지 못했으면 null이며 [KeepEntryEditState.failure]에 이유가 있다. 저장을 시작할 때 둘 다 비우므로 같은 실패가 또 나도 시트가 변화로 받는다.
  Future<KeepEntry?> save() async {
    if (state.busy) return null;
    final int? fee;
    try {
      fee = _parsedFee();
    } on FormatException {
      state = state.copyWith(error: KeepTexts.feeRangeMessage);
      return null;
    }
    state = state.copyWith(busy: true, clearError: true);
    try {
      final updated = await ref
          .read(keepRepositoryProvider)
          .update(
            key.id,
            availableFrom: state.availableFrom,
            hopeFee: fee,
            clearAvailableFrom: state.availableFrom == null,
            clearHopeFee: fee == null,
          );
      if (!ref.mounted) return updated;
      state = state.copyWith(busy: false);
      ref.invalidate(keepListViewModelProvider);
      return updated;
    } catch (error) {
      if (!ref.mounted) return null;
      state = state.copyWith(
        busy: false,
        failure: switch (error) {
          KeepFailure(:final message)
              when message != null && message.trim().isNotEmpty =>
            message,
          _ => KeepTexts.editFailed,
        },
      );
      return null;
    }
  }
}
