import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/faq.dart';

class HelpState {
  const HelpState({this.query = '', this.openIndex = 0});

  final String query;

  /// 열려 있는 질문의 [faqs] 안 번호. 없으면 모두 닫힌 것이다. 검색으로 줄어든 목록에서도
  /// 같은 질문을 가리키도록 목록 안 위치가 아니라 전체 목록의 번호를 쓴다.
  final int? openIndex;

  /// 지금 검색어에 맞는 질문.
  List<Faq> get visible => searchFaqs(query);

  bool isOpen(Faq faq) => openIndex != null && faqs[openIndex!] == faq;
}

/// 고객센터(E8). 질문은 한 번에 하나만 열린다. 처음에는 첫 질문이 열려 있고, 검색을 시작하면
/// 맞는 질문이 모두 닫힌 채로 보인다. 검색어를 다 지우면 처음 모양으로 돌아간다.
final helpViewModelProvider =
    NotifierProvider.autoDispose<HelpViewModel, HelpState>(HelpViewModel.new);

class HelpViewModel extends Notifier<HelpState> {
  @override
  HelpState build() => const HelpState();

  void search(String query) {
    final searching = query.trim().isNotEmpty;
    state = HelpState(query: query, openIndex: searching ? null : 0);
  }

  /// 열린 질문을 누르면 닫고, 닫힌 질문을 누르면 그것만 연다.
  void toggle(Faq faq) {
    final index = faqs.indexOf(faq);
    state = HelpState(
      query: state.query,
      openIndex: state.openIndex == index ? null : index,
    );
  }
}
