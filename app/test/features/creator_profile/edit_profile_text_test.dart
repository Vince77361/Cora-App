import 'package:flutter/material.dart' show StringCharacters;
import 'package:cora/features/creator_profile/presentation/edit_profile_text.dart';
import 'package:cora/features/principles/domain/principles.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('labels fee bands as from-amounts', () {
    expect(feeBandStartLabel(FeeBand.w200k), '20만 원부터');
    expect(feeBandStartLabel(FeeBand.w300k), '30만 원부터');
    expect(feeBandStartLabel(FeeBand.w400k), '40만 원부터');
    expect(feeBandStartLabel(FeeBand.w500kPlus), '50만 원부터');
  });

  test('asks to decide the fee when there are no principles', () {
    expect(feeValueLabel(null), '정하기');
    expect(feeValueLabel(FeeBand.w300k), '30만 원부터');
  });

  test('labels the available date and falls back to anytime', () {
    final today = DateTime(2026, 11, 11);
    expect(availableFromLabel(DateTime(2026, 11, 16), today), '11월 16일 이후');
    // 오늘부터 가능한 것도 날짜로 보인다.
    expect(availableFromLabel(DateTime(2026, 11, 11), today), '11월 11일 이후');
    expect(availableFromLabel(DateTime(2026, 11, 10), today), '언제든');
    expect(availableFromLabel(null, today), '언제든');
  });

  test('prefixes a tag with a hash', () {
    expect(tagLabel('데일리룩'), '#데일리룩');
  });

  test(
    'cleans a typed tag of hashes and spaces and stops at 12 characters',
    () {
      expect(cleanTagInput('#데일리 룩'), '데일리룩');
      expect(cleanTagInput('  ##a b\tc '), 'abc');
      expect(cleanTagInput('가나다라마바사아자차카타파'), '가나다라마바사아자차카타');
      expect(cleanTagInput('가나다라마바사아자차카타파').characters.length, 12);
    },
  );

  test('strips characters the server rejects from a typed tag', () {
    expect(cleanTagInput('데일리-룩'), '데일리룩');
    expect(cleanTagInput('a_b-c.d!e'), 'a_bcde');
    expect(cleanTagInput('룩😀1'), '룩1');
    expect(cleanTagInput('ㄱㅏ'), '');
  });
}
