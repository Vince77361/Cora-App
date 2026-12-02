// 휴대폰 번호를 화면에 보여 주는 모양으로 바꾼다. 번호는 하이픈 없는 숫자(`01012342841`)로
// 다루고, 보여 줄 때만 이 함수들을 쓴다. 11자리가 아니면(입력 중이거나 모르는 모양) 받은
// 그대로 돌려준다.

/// `01000000003` → `010-****-0003`. 가운데 네 자리를 가린다.
String maskPhone(String digits) {
  if (digits.length != 11) return digits;
  return '${digits.substring(0, 3)}-****-${digits.substring(7)}';
}

/// `01000000003` → `010-0000-0003`.
String formatPhone(String digits) {
  if (digits.length != 11) return digits;
  return '${digits.substring(0, 3)}-${digits.substring(3, 7)}-${digits.substring(7)}';
}
