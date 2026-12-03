import 'package:flutter/material.dart';

import '../theme/cora_colors.dart';
import '../theme/cora_text_styles.dart';

/// 버튼이나 안내 곁에 두는 작은 글씨 한 줄(12px `legal`, 보조색). F2 안내 문장과 같은 모양이다.
///
/// 누르는 곳이 없는 글이다. 문구 안의 낱말(예: `이용약관`)에는 링크를 걸지 않는다. 약관 링크가 있는 곳은 로그인(E1)뿐이다.
class FinePrintNotice extends StatelessWidget {
  const FinePrintNotice(this.text, {super.key, this.textAlign});

  final String text;
  final TextAlign? textAlign;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      textAlign: textAlign,
      style: CoraTextStyles.legal.copyWith(color: context.colors.textSecondary),
    );
  }
}
