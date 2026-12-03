import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/browser/in_app_browser.dart';
import '../../../core/browser/mail_launcher.dart';
import '../../../core/config/app_config_provider.dart';
import '../../collaboration/presentation/collaboration_text.dart'
    show mailFailedMessage;
import '../../keep/presentation/widgets/keep_toast.dart';
import 'help_text.dart';

/// 약관 웹 문서의 주소. 이용약관과 개인정보 처리방침이 한 페이지라서 [section](`terms`, `privacy`)을
/// 조각(`#terms`)으로 붙여 그 부분을 가리킨다. [legalUrl]이 비었으면 null이다.
Uri? legalUri(String legalUrl, {String? section}) {
  final uri = Uri.tryParse(legalUrl.trim());
  if (uri == null || uri.toString().isEmpty) return null;
  return section == null ? uri : uri.replace(fragment: section);
}

/// 약관 문서를 앱 안 브라우저로 연다. E8 `약관 보기`와 E4 `약관과 개인정보`는 [section] 없이, E1의 두 링크는
/// `terms`·`privacy`로 부른다. 열 주소가 없거나 열지 못하면 3초 안내를 띄운다.
Future<void> openLegal(
  WidgetRef ref,
  BuildContext context, {
  String? section,
}) async {
  final uri = legalUri(ref.read(appConfigProvider).legalUrl, section: section);
  final browser = ref.read(inAppBrowserProvider);
  final opened = uri != null && await browser.open(uri);
  if (opened || !context.mounted) return;
  showKeepToast(context, HelpTexts.legalOpenFailed);
}

/// 운영자에게 보내는 문의 메일 작성 화면을 연다(`mailto:{OPERATOR_EMAIL}?subject=[Cora] 문의`).
/// 받는 주소가 비었거나 메일 앱을 열지 못하면 기존 `메일 앱을 열지 못했어요.`를 띄운다.
Future<void> openInquiry(WidgetRef ref, BuildContext context) async {
  final email = ref.read(appConfigProvider).operatorEmail.trim();
  final mail = ref.read(mailLauncherProvider);
  final opened =
      email.isNotEmpty &&
      await mail.compose(to: email, subject: HelpTexts.inquirySubject);
  if (opened || !context.mounted) return;
  showKeepToast(context, mailFailedMessage);
}
