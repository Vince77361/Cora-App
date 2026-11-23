import 'package:cora/features/store_onboarding/domain/naver_place.dart';
import 'package:flutter_test/flutter_test.dart';

NaverPlace _place(String name, {String? branchLabel}) => NaverPlace(
  placeKey: 'k',
  name: name,
  address: '서울 성동구 성수이로 100',
  branchLabel: branchLabel,
);

void main() {
  group('baseName', () {
    test(
      'drops the branch tail the real response puts at the end of the name',
      () {
        expect(_place('스타벅스 성수역점', branchLabel: '성수역점').baseName, '스타벅스');
        expect(_place('한그릇 라멘 성수점', branchLabel: '성수점').baseName, '한그릇 라멘');
      },
    );

    test('trims the spaces left around the cut', () {
      expect(_place('한그릇 라멘   성수점', branchLabel: ' 성수점 ').baseName, '한그릇 라멘');
    });

    test('keeps the name when there is no branch label', () {
      expect(_place('한그릇 분식').baseName, '한그릇 분식');
      expect(_place('한그릇 분식', branchLabel: '').baseName, '한그릇 분식');
      expect(_place('한그릇 분식', branchLabel: '   ').baseName, '한그릇 분식');
    });

    test('keeps the name when it does not end with the branch label', () {
      expect(_place('한그릇 라멘 성수', branchLabel: '성수점').baseName, '한그릇 라멘 성수');
      expect(_place('성수점 한그릇 라멘', branchLabel: '성수점').baseName, '성수점 한그릇 라멘');
    });

    test('keeps the name when the whole name is the branch label', () {
      expect(_place('성수점', branchLabel: '성수점').baseName, '성수점');
    });

    test('drops only the branch word when the search was a partial name', () {
      // 검색어가 브랜드 이름 일부여도 이름은 제목 전체이고 지점은 `점`으로 끝나는 마지막 마디다.
      expect(_place('한그릇 라멘 성수점', branchLabel: '성수점').baseName, '한그릇 라멘');
      expect(_place('한그릇 라멘 합정점', branchLabel: '합정점').baseName, '한그릇 라멘');
      expect(_place('한그릇 분식').baseName, '한그릇 분식');
      expect(_place('스타벅스 성수역점', branchLabel: '성수역점').baseName, '스타벅스');
    });

    test('keeps the whole name when the label is not the end of the name', () {
      expect(
        _place('한그릇 라멘 성수점 본관', branchLabel: '성수점').baseName,
        '한그릇 라멘 성수점 본관',
      );
    });
  });
}
