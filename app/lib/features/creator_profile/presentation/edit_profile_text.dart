import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart' show StringCharacters;

import '../../principles/domain/principles.dart';

/// 프로필 수정(E6)의 문구. 캔버스(NEditProfile)에 있는 것은 그대로고, `[제안]`이 붙은 것은 캔버스 밖이다.
abstract final class EditProfileText {
  static const title = '프로필 수정';
  static const currentPhoto = '현재 프로필 사진';
  static const changePhoto = '사진 바꾸기';
  static const nameLabel = '활동명';
  static const bioLabel = '소개';
  static const tagsLabel = '잘 만드는 콘텐츠';
  static const addTag = '+ 추가';
  static const feeLabel = '희망 제작비';
  static const availableLabel = '가능한 시작일';
  static const save = '저장하기';

  // [제안] 캔버스 밖.
  /// 협업 원칙이 없어 희망 제작비를 아직 못 정했을 때 칸에 보이는 글.
  static const feeUnset = '정하기';

  /// 날짜가 비었거나 지났을 때 가능한 시작일 칸에 보이는 글.
  static const availableAnytime = '언제든';

  static const feeSheetTitle = '희망 제작비';
  static const dateSheetTitle = '가능한 시작일';
  static const dateSet = '정하기';
  static const dateClear = '지우기';
  static const removeTagTitle = '꼬리표를 지울까요?';
  static const removeTag = '지우기';
  static const cancel = '취소';
  static const addTagTitle = '꼬리표 추가';
  static const addTagField = '꼬리표';
  static const addTagHint = '데일리룩';
  static const addTagConfirm = '추가';
  static const loadFailed = '프로필을 불러오지 못했어요.';

  // 저장·사진 고르기가 실패했을 때의 3초 안내(만들기 화면과 같은 문구).
  static const saveFailed = '저장하지 못했어요. 다시 시도해 주세요.';
  static const photoTooLarge = '사진이 너무 커요. 5MB 이하로 골라 주세요.';
  static const rateLimited = '사진을 너무 많이 올렸어요. 잠시 뒤에 다시 시도해 주세요.';

  /// 자유 꼬리표는 3개까지(서버 `MAX_CUSTOM_TAGS`), 한 개는 12자까지.
  static const maxCustomTags = 3;
  static const maxTagLength = 12;
}

/// 희망 제작비 구간의 이름: `30만 원부터`.
String feeBandStartLabel(FeeBand band) => switch (band) {
  FeeBand.w200k => '20만 원부터',
  FeeBand.w300k => '30만 원부터',
  FeeBand.w400k => '40만 원부터',
  FeeBand.w500kPlus => '50만 원부터',
};

/// 희망 제작비 칸의 글. 협업 원칙이 없으면(구간이 null) `정하기`.
String feeValueLabel(FeeBand? band) =>
    band == null ? EditProfileText.feeUnset : feeBandStartLabel(band);

/// 가능한 시작일 칸의 글: `11월 16일 이후`. 비었거나 오늘보다 앞이면 `언제든`. [today]는 한국 날짜다.
String availableFromLabel(DateTime? date, DateTime today) {
  if (date == null) return EditProfileText.availableAnytime;
  final day = DateTime(date.year, date.month, date.day);
  if (day.isBefore(DateTime(today.year, today.month, today.day))) {
    return EditProfileText.availableAnytime;
  }
  return '${day.month}월 ${day.day}일 이후';
}

/// 꼬리표를 화면에 보이는 모양으로: `#데일리룩`.
String tagLabel(String tag) => '#$tag';

/// 꼬리표 입력에서 서버가 받지 않는 글자(한글·영문·숫자·`_` 밖의 것, `#`·공백 포함)를 떼고 12자까지만 남긴다.
/// 서버도 앞의 `#`·공백을 제거하고 12자로 다듬은 뒤 같은 글자 규칙으로 검사하므로, 입력 때 미리 걸러 저장 때 400을 만나지 않게 한다.
String cleanTagInput(String input) {
  final cleaned = input.replaceAll(RegExp(r'[^가-힣A-Za-z0-9_]'), '');
  final characters = cleaned.characters;
  return characters.length <= EditProfileText.maxTagLength
      ? cleaned
      : characters.take(EditProfileText.maxTagLength).toString();
}

/// 꼬리표 입력 칸에 붙이는 규칙: 서버가 받지 않는 글자는 입력되지 않고 12자를 넘으면 막는다(붙여 넣기도 같이 다듬는다).
final tagInputFormatter = TextInputFormatter.withFunction((oldValue, newValue) {
  final cleaned = cleanTagInput(newValue.text);
  if (cleaned == newValue.text) return newValue;
  return TextEditingValue(
    text: cleaned,
    selection: TextSelection.collapsed(offset: cleaned.length),
  );
});
