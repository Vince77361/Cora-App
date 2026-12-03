import 'package:cora/features/help/domain/faq.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('has the five questions from the design in order', () {
    expect(faqs.map((f) => f.question), [
      '정산은 언제 들어오나요?',
      '팔로워가 적어도 오퍼를 받을 수 있나요?',
      '계약 조건을 바꾸고 싶어요.',
      '상대가 약속을 지키지 않아요.',
      '계정을 삭제하고 싶어요.',
    ]);
  });

  test('finds a question ignoring spaces', () {
    expect(searchFaqs('회원탈퇴').single, faqs[4]);
  });

  test('finds a question by its answer text', () {
    expect(searchFaqs('신고하기').single, faqs[3]);
  });

  test('ignores spaces typed in the query', () {
    expect(searchFaqs('  정 산  ').first, faqs[0]);
  });

  test('returns every question for an empty query', () {
    expect(searchFaqs(''), faqs);
    expect(searchFaqs('   '), faqs);
  });

  test('returns nothing when no question matches', () {
    expect(searchFaqs('없는말없는말'), isEmpty);
  });
}
