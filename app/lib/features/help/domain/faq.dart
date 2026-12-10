/// 고객센터(E8)의 자주 묻는 질문 한 개.
class Faq {
  const Faq({required this.question, required this.answer});

  final String question;
  final String answer;
}

/// 설계 2장 E8의 다섯 개(정산·조건 수정 두 답은 2026-12-10에 공통 모델 2·7·24·25장에 맞춰 고쳤다). 서버 없이 앱에 넣어 두고, 바꾸려면 앱을 다시 낸다.
const faqs = <Faq>[
  Faq(
    question: '정산은 언제 들어오나요?',
    answer:
        '게시 링크를 내면 광고주가 납품을 확인하고(48시간 안에 답이 없으면 자동으로 확인돼요), 7일간 조회수를 집계해요. 납품과 조회 자료(조회수 수당이 있을 때)가 확인되면 다음 주 수요일에 등록한 계좌로 보내드려요.',
  ),
  Faq(
    question: '팔로워가 적어도 오퍼를 받을 수 있나요?',
    answer: '네. Cora는 팔로워 수보다 콘텐츠를 보고 연결해요. 포트폴리오를 채울수록 추천이 늘어요.',
  ),
  Faq(
    question: '계약 조건을 바꾸고 싶어요.',
    answer:
        '제안함에서 해당 제안을 열어 새 판본을 보내요. 광고주는 "고쳐서 다시 보내기", 크리에이터는 "내 방식으로 제안"을 누르면 돼요. 상대가 그 판본을 수락하면 조건이 정해지고, 수락한 뒤에는 바꿀 수 없어요. 대화방에서는 조건을 바꾸지 않아요.',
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
