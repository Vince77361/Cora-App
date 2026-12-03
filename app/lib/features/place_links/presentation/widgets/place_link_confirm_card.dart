import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_pill_button.dart';
import '../../../collaboration/presentation/link_launcher.dart';
import '../../domain/place_link_card.dart';

/// "이 가게가 맞나요?" 확인 카드(캔버스 밖, 설계 7.2). 글이 가리키는 곳과 내 가게를 나란히 보이고
/// `맞아요`·`아니에요`로 답하게 한다. 답을 서버에 보내는 일은 [onAnswer]를 받은 쪽이 한다.
class PlaceLinkConfirmCard extends ConsumerWidget {
  const PlaceLinkConfirmCard({
    super.key,
    required this.card,
    required this.onAnswer,
    this.enabled = true,
  });

  final PlaceLinkCard card;

  /// `맞아요`면 true, `아니에요`면 false.
  final void Function(bool yes) onAnswer;

  /// false이면 두 버튼을 누를 수 없다(답을 보내는 동안 같은 카드에 두 번 답하지 않게).
  final bool enabled;

  static const title = '이 가게가 맞나요?';
  static const noAddress = '주소 없음';
  static const openPost = '글 보기';
  static const yes = '맞아요';
  static const no = '아니에요';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    // 서버가 준 주소라도 http(s)가 아니면 열지 않는다. 열 수 없으면 링크 자체를 감춘다.
    final postUri = openableLink(card.postUrl);
    final place = [
      if (card.refName != null && card.refName!.isNotEmpty) card.refName!,
      card.refAddress == null || card.refAddress!.isEmpty
          ? noAddress
          : card.refAddress!,
    ].join(' · ');
    return DecoratedBox(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.panel),
      ),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(
                title,
                style: CoraTextStyles.heading.copyWith(color: c.text),
              ),
            ),
            const SizedBox(height: 12),
            Text(place, style: CoraTextStyles.body.copyWith(color: c.text)),
            const SizedBox(height: 4),
            Text(
              '내 가게: ${card.storeName}',
              style: CoraTextStyles.bodySmall.copyWith(color: c.textSecondary),
            ),
            if (postUri != null)
              Align(
                alignment: Alignment.centerLeft,
                child: Semantics(
                  button: true,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () =>
                        ref.read(externalLinkLauncherProvider).open(postUri),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      child: Text(
                        openPost,
                        style: CoraTextStyles.label.copyWith(
                          color: c.text,
                          decoration: TextDecoration.underline,
                          decorationColor: c.text,
                        ),
                      ),
                    ),
                  ),
                ),
              )
            else
              const SizedBox(height: 10),
            const SizedBox(height: 6),
            Row(
              spacing: 8,
              children: [
                Expanded(
                  child: CoraPillButton(
                    label: yes,
                    height: 48,
                    onPressed: enabled ? () => onAnswer(true) : null,
                    background: c.primaryAction,
                    foreground: c.onPrimaryAction,
                    textStyle: CoraTextStyles.buttonMedium,
                  ),
                ),
                Expanded(
                  child: CoraPillButton(
                    label: no,
                    height: 48,
                    onPressed: enabled ? () => onAnswer(false) : null,
                    background: c.subtleAction,
                    foreground: c.onSubtleAction,
                    textStyle: CoraTextStyles.buttonMedium,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
