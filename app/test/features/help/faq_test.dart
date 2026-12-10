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

  test('settlement answer names the delivery and data confirmation steps', () {
    final answer = faqs[0].answer;
    expect(answer, isNot(contains('유지되면')));
    for (final word in ['납품', '48시간', '링크를 낸 때부터', '7일', '조회 자료', '수요일']) {
      expect(answer, contains(word));
    }
  });

  test('terms answer points to the proposal box and not the chat room', () {
    final answer = faqs[2].answer;
    for (final word in ['제안함', '내가 응답할 차례', '고쳐서 다시 보내기', '내 방식으로 제안', '판본']) {
      expect(answer, contains(word));
    }
    expect(answer, isNot(contains('조건 수정 제안')));
    expect(answer, contains('대화방에서는 조건을 바꾸지 않아요'));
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
