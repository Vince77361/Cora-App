/// 공용 토스트(`showCoraToast`)의 위치 값. 캔버스 밖 값이다.
abstract final class CoraToastTokens {
  /// 토스트가 키보드·홈 막대 위에서 기본으로 떨어지는 거리.
  static const baseBottom = 24.0;

  /// 시트 바닥의 확정 단추(높이 58, 아래 여백 32)와 채팅 입력 줄을 가리지 않도록 기본 위치에 더하는 거리.
  /// 기본 거리와 합쳐 96이 되어, 옛 채팅 SnackBar(`CoraChatTokens.toastBottomMargin`)와 같은 높이다.
  static const aboveActionBar = 72.0;

  /// 시트 확정 단추 아래에 보조 단추가 하나 더 있는 시트(차단, 오퍼 취소 확인)용. 보조 단추 높이와 단추 사이 간격을 더한다.
  static const aboveTwoButtonBar =
      aboveActionBar + actionButtonHeight + actionButtonGap;

  /// 시트의 단추 한 줄 높이(`CoraPrimaryButton.height`·`CoraSecondaryButton.height`와 같다)와 단추 사이 간격.
  static const actionButtonHeight = 58.0;
  static const actionButtonGap = 8.0;
}
