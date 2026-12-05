import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/text/utf16_length_limiting_formatter.dart';
import '../../../core/theme/cora_colors.dart';
import '../../../core/theme/cora_shapes.dart';
import '../../../core/theme/cora_text_styles.dart';
import '../../../core/ui/cora_field_box.dart';
import '../../../core/ui/cora_pressable.dart';
import '../../../core/ui/cora_primary_button.dart';
import '../domain/featured_post_report_repository.dart';
import '../domain/reported_post_ids.dart';
import 'report_text.dart';

/// 대표 게시물 신고 시트를 올린다. 사유 넷 중 하나와 자세한 내용(선택)을 받아 신고한다.
///
/// 돌려주는 값은 "그 게시물을 목록에서 빼도 되는가"다. 접수했거나(201), 이미 신고했거나(409), 게시물이 이미
/// 없어졌으면(404) true이고, 시트를 그냥 닫았으면 false다. 결과는 시트가 닫힌 뒤에도 남도록 부른 쪽 화면의
/// `ScaffoldMessenger`에 잠깐 알린다. 요청이 실패하면 시트를 연 채 시트 안에 안내한다.
/// 안내는 바닥에서 [bottomClearance]만큼 위에 뜬다: 바닥에 버튼이 있는 화면(릴스의 `제안하기`)이 그 높이를 넘겨 안내가 버튼을
/// 가리지 않게 한다.
Future<bool> showReportSheet(
  BuildContext context, {
  required String postId,
  double bottomClearance = 24,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  final c = context.colors;
  final outcome = await showModalBottomSheet<_Outcome>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    // 바탕은 시트 안에서 칠한다. 시트가 열린 채 밝기가 바뀌어도 따라가게 한다.
    backgroundColor: Colors.transparent,
    barrierColor: c.scrim.withValues(alpha: 0.4),
    elevation: 0,
    showDragHandle: false,
    builder: (context) => DecoratedBox(
      decoration: BoxDecoration(
        color: context.colors.background,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(CoraRadius.xxl),
        ),
      ),
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: FeaturedPostReportSheet(postId: postId),
      ),
    ),
  );
  if (outcome == null) return false;
  _toast(messenger, c, outcome.message, bottomClearance);
  return true;
}

/// 시트가 닫히며 돌려주는 결과와, 그때 알릴 말.
enum _Outcome {
  filed(ReportTexts.done),
  duplicate(ReportTexts.alreadyFiled),
  missing(ReportTexts.missing);

  const _Outcome(this.message);
  final String message;
}

void _toast(
  ScaffoldMessengerState messenger,
  CoraColors c,
  String text,
  double bottomClearance,
) {
  messenger
    ..clearSnackBars()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        margin: EdgeInsets.fromLTRB(16, 0, 16, bottomClearance),
        backgroundColor: c.text,
        duration: const Duration(seconds: 3),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(CoraRadius.pill),
        ),
        content: Semantics(
          liveRegion: true,
          child: Text(
            text,
            textAlign: TextAlign.center,
            style: CoraTextStyles.bodySmall.copyWith(color: c.background),
          ),
        ),
      ),
    );
}

class FeaturedPostReportSheet extends ConsumerStatefulWidget {
  const FeaturedPostReportSheet({super.key, required this.postId});

  final String postId;

  @override
  ConsumerState<FeaturedPostReportSheet> createState() =>
      _FeaturedPostReportSheetState();
}

class _FeaturedPostReportSheetState
    extends ConsumerState<FeaturedPostReportSheet> {
  final _detail = TextEditingController();
  ReportReason? _reason;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _detail.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final reason = _reason;
    if (reason == null || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    _Outcome? outcome;
    try {
      await ref
          .read(featuredPostReportRepositoryProvider)
          .report(widget.postId, reason, note: _detail.text);
      outcome = _Outcome.filed;
    } on ReportAlreadyFiled {
      outcome = _Outcome.duplicate;
    } on ReportTargetMissing {
      outcome = _Outcome.missing;
    } catch (_) {
      outcome = null;
    }
    if (!mounted) return;
    if (outcome != null) {
      // 접수·중복·없음 모두 그 칸을 목록에서 빼도 된다는 뜻이다. 시트를 띄운 화면이 아닌 다른 화면(돌아갈 릴스 피드)도
      // 알아야 해서 시트가 닫히기 전에 세션 목록에 남긴다.
      ref.read(reportedPostIdsProvider.notifier).add(widget.postId);
      Navigator.of(context).pop(outcome);
    } else {
      setState(() {
        _busy = false;
        _error = ReportTexts.failed;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(16, 28, 16, bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Semantics(
              header: true,
              child: Text(
                ReportTexts.title,
                style: CoraTextStyles.heading.copyWith(color: c.text),
              ),
            ),
          ),
          const SizedBox(height: 8),
          for (final reason in ReportReason.values)
            _ReasonRow(
              label: ReportTexts.reason(reason),
              picked: _reason == reason,
              onTap: _busy ? null : () => setState(() => _reason = reason),
            ),
          const SizedBox(height: 12),
          CoraFieldBox(
            label: ReportTexts.detail,
            controller: _detail,
            enabled: !_busy,
            inputFormatters: const [
              Utf16LengthLimitingFormatter(ReportTexts.detailMax),
            ],
            minLines: 3,
            maxLines: 5,
            keyboardType: TextInputType.multiline,
            textInputAction: TextInputAction.newline,
            onChanged: (_) {},
          ),
          const SizedBox(height: 20),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: CoraTextStyles.meta.copyWith(color: c.text),
                ),
              ),
            ),
          CoraPrimaryButton(
            label: ReportTexts.submit,
            onPressed: _reason == null || _busy ? null : _submit,
          ),
        ],
      ),
    );
  }
}

/// 사유 하나를 고르는 줄(높이 56 이상). 오른쪽의 동그라미가 고른 것에서 라임으로 찬다.
class _ReasonRow extends StatelessWidget {
  const _ReasonRow({
    required this.label,
    required this.picked,
    required this.onTap,
  });

  final String label;
  final bool picked;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      inMutuallyExclusiveGroup: true,
      selected: picked,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap ?? () {},
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 56),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(
                spacing: 12,
                children: [
                  Expanded(
                    child: Text(
                      label,
                      style: CoraTextStyles.bodyLarge.copyWith(
                        fontWeight: FontWeight.w400,
                        color: c.text,
                      ),
                    ),
                  ),
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: picked ? c.accent : Colors.transparent,
                      shape: BoxShape.circle,
                      border: picked
                          ? null
                          : Border.all(color: c.line, width: 1.5),
                    ),
                    child: SizedBox.square(
                      dimension: 24,
                      child: picked
                          ? Center(
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  color: c.onAccent,
                                  shape: BoxShape.circle,
                                ),
                                child: const SizedBox.square(dimension: 8),
                              ),
                            )
                          : null,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
