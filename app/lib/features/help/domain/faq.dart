/// 고객센터(E8)의 자주 묻는 질문 한 개.
class Faq {
  const Faq({required this.question, required this.answer});

  final String question;
  final String answer;
}

/// 설계 2장 E8의 다섯 개. 서버 없이 앱에 넣어 두고, 바꾸려면 앱을 다시 낸다.
const faqs = <Faq>[
  Faq(
    question: '정산은 언제 들어오나요?',
    answer: '콘텐츠가 올라오고 7일 동안 유지되면, 다음 주 수요일에 등록한 계좌로 보내드려요.',
  ),
  Faq(
    question: '팔로워가 적어도 오퍼를 받을 수 있나요?',
    answer: '네. Cora는 팔로워 수보다 콘텐츠를 보고 연결해요. 포트폴리오를 채울수록 추천이 늘어요.',
  ),
  Faq(
    question: '계약 조건을 바꾸고 싶어요.',
    answer: '대화방에서 조건 수정 제안을 보내면, 상대가 확인한 뒤 새 버전으로 기록돼요.',
  ),
  Faq(
    question: '상대가 약속을 지키지 않아요.',
    answer: '대화방 메뉴의 신고하기를 눌러주세요. 보관 중인 금액은 확인이 끝날 때까지 지급되지 않아요.',
  ),
  Faq(
    question: '계정을 삭제하고 싶어요.',
    answer: '설정 아래 회원 탈퇴에서 할 수 있어요. 진행 중인 협업이 있으면 먼저 마무리해야 해요.',
  ),
];

final _spaces = RegExp(r'\s+');

String _squash(String text) => text.replaceAll(_spaces, '').toLowerCase();

/// 질문과 답에서 띄어쓰기를 뺀 글자로 [query]를 찾는다. 사람이 띄어쓰기를 다르게 쳐도
/// 찾도록 양쪽 모두에서 공백을 지운다. 빈 검색어(공백뿐인 것 포함)는 전체를 돌려준다.
List<Faq> searchFaqs(String query) {
  final needle = _squash(query);
  if (needle.isEmpty) return faqs;
  return [
    for (final faq in faqs)
      if (_squash(faq.question).contains(needle) ||
          _squash(faq.answer).contains(needle))
        faq,
  ];
}
