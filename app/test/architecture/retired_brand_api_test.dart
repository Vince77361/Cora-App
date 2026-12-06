import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// 광고주 통합 2가 서버에서 지우고 생성 클라이언트(`cora_api`)를 다시 만들면 사라지는 이름(설계 6.2.3·5.3).
/// 앱 코드가 이 이름을 하나라도 부르면 재생성 커밋에서 앱이 컴파일되지 않으므로, 통합 1에서 먼저 없앤 것을
/// 여기서 지킨다. 통합 2가 더 지우면 그 계획이 목록에 더한다.
const _retiredNames = [
  'BrandsApi',
  'CampaignsApi',
  'TermsApi',
  'ContractsApi',
  'DraftsApi',
  'GuidesApi',
  'CollaborationDraftsApi',
  'ProposalInboxApi',
  'getCampaignDetail',
  'getCreatorCard',
  'listCreatorRecommendations',
  'listReceivedProposals',
  'createInquiry',
  'compareCandidates',
  'dropCollaboration',
  'acceptMessageRequest',
  'declineMessageRequest',
  'listTermsProposalInbox',
  'brandContract',
  'maxByCommissioner.brand',
  'brandProgress',
  'campaignBudgetLeft',
  'BrandUsageRights',
  'TermsVersionModel',
  'KeepCounterpartKind.BRAND',
  'KeepNextActionKind.LIKE_CAMPAIGN',
  'KeepNextActionKind.LIKE_CREATOR',
  'NewProposalRecipientKind.BRAND',
  // 메시지 요청 묶음. 대화 목록은 방을 `status`로만 거른다.
  'ConversationSection.REQUEST',
  // 통합 2 계획 Task 4~9와 대조해 더한 것(2026-11-29 검토).
  'listInterests',
  'CollaborationNextAction',
  'CollaborationCampaignModel',
  'CampaignBudgetLeftModel',
  'BrandProgressModel',
  'campaignTerms',
  'CampaignTermsModel',
  'CreatePhotoUploadDtoPurposeEnum.BRAND_PHOTO',
  // 브랜드의 관심에 붙이던 보상 제안(`PutDecisionDto.proposal`). 조율 판단 2026-11-29.
  'BrandProposalDto',
  // 광고주 AI 초안(콘텐츠 초안)은 AI 제작 폐기로 서버에서 지워졌다(2026-12-06). 앱은 이 API를 부르지 않는다.
  'ContentDraftsApi',
  'ContentDraftModel',
  'ContentDraftKind',
  'listMyContentDrafts',
  'regenerateMyContentDraft',
];

/// 이름 앞뒤가 식별자 글자가 아닐 때만 걸린다(`ContentDraftsApi`는 `DraftsApi`에 걸리지 않는다).
/// 한계: 점이 든 이름은 글자 그대로만 찾는다. Dart 점 줄임(`case .BRAND:`)이나 `?.`(`maxByCommissioner?.brand`)로
/// 쓰면 걸리지 않으므로, 생성 enum의 브랜드 값은 계속 `_` 기본 갈래로만 받는다.
RegExp _wordPattern(String name) =>
    RegExp('(?<![A-Za-z0-9_\$])${RegExp.escape(name)}(?![A-Za-z0-9_\$])');

void main() {
  test(
    'app code calls none of the generated names the server merge removes',
    () {
      final files =
          Directory('lib')
              .listSync(recursive: true)
              .whereType<File>()
              .where((f) => f.path.endsWith('.dart'))
              .toList()
            ..sort((a, b) => a.path.compareTo(b.path));
      expect(files, isNotEmpty, reason: 'lib 아래 Dart 파일을 읽지 못했다');

      final patterns = {for (final n in _retiredNames) n: _wordPattern(n)};
      final hits = <String>[];
      for (final file in files) {
        final lines = file.readAsLinesSync();
        for (var i = 0; i < lines.length; i++) {
          for (final entry in patterns.entries) {
            if (entry.value.hasMatch(lines[i])) {
              hits.add('${file.path}:${i + 1}: ${entry.key}');
            }
          }
        }
      }

      expect(hits, isEmpty, reason: '지운 생성 이름을 부르는 곳:\n${hits.join('\n')}');
    },
  );
}
