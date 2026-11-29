import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// 크리에이터가 보는 화면에서 상대를 3인칭으로 부르는 문구를 모은 파일(광고주 통합 설계 6.3.4, Ruling M2).
/// 팝업 운영자도 광고주가 되므로 크리에이터에게 상대를 "사장님"이라 부르면 틀린 말이 될 수 있다. 광고주 본인
/// 화면(`store_home`, `trial_*`, `store_result`)은 캔버스대로 "사장님"을 쓰고, 보는 사람에 따라 갈리는 F4
/// (`view_report_page`)는 화면 시험이 지킨다.
const _creatorFacingFiles = [
  'lib/features/collaboration/presentation/collaboration_text.dart',
  'lib/features/keep/presentation/keep_text.dart',
  'lib/features/discovery/presentation/creator_discovery_text.dart',
  'lib/features/store_browse/presentation/pages/store_detail_page.dart',
  'lib/features/proposals/presentation/pages/counter_proposal_page.dart',
  'lib/features/offers/presentation/pages/received_offers_page.dart',
  'lib/features/proposals/presentation/pages/proposal_detail_page.dart',
  'lib/features/creator_profile/presentation/pages/creator_profile_setup_page.dart',
  'lib/features/featured_posts/presentation/featured_posts_text.dart',
];

/// 한 줄 안에서 닫히는 따옴표 문자열(설계의 grep 기준과 같다). 주석 줄은 앞에서 거른다.
final _quoted = RegExp(
  r"'(?:[^'\\]|\\.)*'"
  '|'
  r'"(?:[^"\\]|\\.)*"',
);

void main() {
  test('no creator-facing copy calls the counterpart 사장님', () {
    final hits = <String>[];
    for (final path in _creatorFacingFiles) {
      final lines = File(path).readAsLinesSync();
      for (var i = 0; i < lines.length; i++) {
        final line = lines[i];
        if (line.trimLeft().startsWith('//')) continue;
        for (final m in _quoted.allMatches(line)) {
          if (m.group(0)!.contains('사장님')) hits.add('$path:${i + 1}');
        }
      }
    }
    expect(hits, isEmpty);
  });
}
