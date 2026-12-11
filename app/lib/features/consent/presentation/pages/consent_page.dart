import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_icon_painters.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../account_deletion/presentation/widgets/withdraw_link.dart';
import '../../../auth/domain/auth_repository_provider.dart';
import '../../../help/presentation/legal_links.dart';
import '../../../onboarding/domain/me.dart';
import '../../../onboarding/presentation/viewmodels/me_view_model.dart';
import '../../domain/consent_repository.dart';
import '../viewmodels/consent_view_model.dart';

/// 약관·개인정보 동의 화면들(캔버스에 없음 — 문구와 모양은 소유자 확인 전의 임시다).
///
/// 서버의 `consentRequired`가 참이면 라우터가 이 경로(`/consent`)로만 보낸다. 까닭에 따라 하나가 뜬다.
/// - 첫 로그인이고 만 14세 확인이 필요하다: 한 줄과 확인 버튼만 있는 화면. 누르면 기록한다(A안, E1의 안내가 첫 동의).
/// - 첫 로그인이고 만 14세 확인이 필요 없다: 화면 없이 기록한다. 기록하는 동안 불러오는 중만 보인다.
/// - 약관·방침 버전이 바뀌었다: "약관이 바뀌었어요" 동의 화면. 필수 항목을 모두 체크해야 시작할 수 있다.
class ConsentPage extends ConsumerWidget {
  const ConsentPage({super.key});

  static const changedTitle = '약관이 바뀌었어요';
  static const changedBody = '계속 쓰려면 아래 내용에 동의해 주세요.';
  static const termsLabel = '이용약관 (필수)';
  static const privacyLabel = '개인정보 처리방침 (필수)';
  static const ageLabel = '만 14세 이상이에요 (필수)';
  static const viewLabel = '보기';
  static const startLabel = '동의하고 시작하기';
  static const ageLine = '만 14세 이상이에요';
  static const ageConfirmLabel = '확인';
  static const saveFailed = '동의를 저장하지 못했어요.';
  static const signOutLabel = '로그아웃';

  static const termsRowKey = ValueKey<String>('ConsentPage.terms');
  static const privacyRowKey = ValueKey<String>('ConsentPage.privacy');
  static const ageRowKey = ValueKey<String>('ConsentPage.age');
  static const startKey = ValueKey<String>('ConsentPage.start');
  static const ageConfirmKey = ValueKey<String>('ConsentPage.ageConfirm');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meViewModelProvider).value;
    final Widget body;
    if (me == null) {
      // 라우터가 내 정보를 읽은 뒤에만 이 화면을 연다. 읽는 중에 잠깐 비는 사이는 불러오는 중으로 둔다.
      body = const CoraStateView.loading();
    } else if (me.consentReason == ConsentReason.first) {
      body = me.ageConfirmationRequired
          ? const _AgeConfirm()
          : const _SilentRecord();
    } else {
      body = _ConsentForm(ageRequired: me.ageConfirmationRequired);
    }
    return Scaffold(body: SafeArea(bottom: false, child: body));
  }
}

/// 기록에 실패했을 때 세 화면이 함께 쓰는 안내. 다시 시도와 로그아웃(동의하지 않고 나가는 길)이다.
Widget _failedView(WidgetRef ref, {required VoidCallback onRetry}) {
  return CoraStateView.loadFailed(
    title: ConsentPage.saveFailed,
    onRetry: onRetry,
    secondaryLabel: ConsentPage.signOutLabel,
    onSecondary: () => unawaited(ref.read(authRepositoryProvider).signOut()),
  );
}

/// 첫 로그인(만 14세 확인 없음): 화면 없이 기록한다. 이 위젯이 처음 그려질 때 한 번만 보낸다.
class _SilentRecord extends ConsumerStatefulWidget {
  const _SilentRecord();

  @override
  ConsumerState<_SilentRecord> createState() => _SilentRecordState();
}

class _SilentRecordState extends ConsumerState<_SilentRecord> {
  /// 이미 한 번 기록했는데도 다시 이 화면에 왔다면 자동으로 되풀이하지 않고 사용자가 다시 시도하게 한다.
  bool _stopped = false;

  @override
  void initState() {
    super.initState();
    if (ref.read(consentViewModelProvider.notifier).successCount > 0) {
      _stopped = true;
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => _record());
  }

  void _record() {
    if (!mounted) return;
    setState(() => _stopped = false);
    unawaited(
      ref
          .read(consentViewModelProvider.notifier)
          .submit(via: ConsentVia.signInNotice, ageOver14: false),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(consentViewModelProvider);
    if (_stopped || (state.hasError && !state.isLoading)) {
      return _failedView(ref, onRetry: _record);
    }
    return const CoraStateView.loading();
  }
}

/// 첫 로그인(만 14세 확인 필요): 한 줄과 확인 버튼만 있다. 누르면 약관·방침과 만 14세 확인을 함께 기록한다.
class _AgeConfirm extends ConsumerWidget {
  const _AgeConfirm();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final state = ref.watch(consentViewModelProvider);
    final bottom = _bottomInset(context);
    void confirm() => unawaited(
      ref
          .read(consentViewModelProvider.notifier)
          .submit(via: ConsentVia.signInNotice, ageOver14: true),
    );
    return Column(
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, _top, 24, 24),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                ConsentPage.ageLine,
                style: CoraTextStyles.display.copyWith(color: c.text),
              ),
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (state.hasError && !state.isLoading) const _FailedLine(),
              CoraPrimaryButton(
                key: ConsentPage.ageConfirmKey,
                label: ConsentPage.ageConfirmLabel,
                look: CoraPrimaryButtonLook.accent,
                onPressed: state.isLoading ? null : confirm,
              ),
              const SizedBox(height: 6),
              const _SignOutButton(),
              // 동의하지 않고 나가는 길은 로그아웃 말고 탈퇴도 있다(공통 모델 20장). 설정에 갈 수 없는 상태라 여기 둔다.
              const WithdrawLink(),
            ],
          ),
        ),
      ],
    );
  }
}

/// 약관 버전이 바뀌었을 때의 동의 화면. 필수 항목을 모두 체크해야 시작 버튼이 켜진다.
class _ConsentForm extends ConsumerStatefulWidget {
  const _ConsentForm({required this.ageRequired});

  /// 만 14세 확인을 이번에 받아야 하는가. 예전에 확인했으면 다시 묻지 않는다.
  final bool ageRequired;

  @override
  ConsumerState<_ConsentForm> createState() => _ConsentFormState();
}

class _ConsentFormState extends ConsumerState<_ConsentForm> {
  bool _terms = false;
  bool _privacy = false;
  bool _age = false;

  bool get _allChecked => _terms && _privacy && (!widget.ageRequired || _age);

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final state = ref.watch(consentViewModelProvider);
    final saving = state.isLoading;
    final bottom = _bottomInset(context);
    void start() => unawaited(
      ref
          .read(consentViewModelProvider.notifier)
          .submit(
            via: ConsentVia.consentScreen,
            ageOver14: widget.ageRequired && _age,
          ),
    );
    return Column(
      children: [
        // 글자가 커져도 넘치지 않도록 내용은 스크롤되고, 아래 버튼은 고정이다.
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(24, _top, 24, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  ConsentPage.changedTitle,
                  style: CoraTextStyles.display.copyWith(color: c.text),
                ),
                const SizedBox(height: 12),
                Text(
                  ConsentPage.changedBody,
                  style: CoraTextStyles.body.copyWith(color: c.textSecondary),
                ),
                const SizedBox(height: 28),
                _ConsentRow(
                  rowKey: ConsentPage.termsRowKey,
                  label: ConsentPage.termsLabel,
                  checked: _terms,
                  onToggle: () => setState(() => _terms = !_terms),
                  onView: () =>
                      unawaited(openLegal(ref, context, section: 'terms')),
                ),
                _ConsentRow(
                  rowKey: ConsentPage.privacyRowKey,
                  label: ConsentPage.privacyLabel,
                  checked: _privacy,
                  onToggle: () => setState(() => _privacy = !_privacy),
                  onView: () =>
                      unawaited(openLegal(ref, context, section: 'privacy')),
                ),
                if (widget.ageRequired)
                  _ConsentRow(
                    rowKey: ConsentPage.ageRowKey,
                    label: ConsentPage.ageLabel,
                    checked: _age,
                    onToggle: () => setState(() => _age = !_age),
                  ),
              ],
            ),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (state.hasError && !saving) const _FailedLine(),
              CoraPrimaryButton(
                key: ConsentPage.startKey,
                label: ConsentPage.startLabel,
                look: CoraPrimaryButtonLook.accent,
                onPressed: _allChecked && !saving ? start : null,
              ),
              const SizedBox(height: 6),
              const _SignOutButton(),
              // 동의하지 않고 나가는 길은 로그아웃 말고 탈퇴도 있다(공통 모델 20장). 설정에 갈 수 없는 상태라 여기 둔다.
              const WithdrawLink(),
            ],
          ),
        ),
      ],
    );
  }
}

/// 동의하지 않으면 계속 쓸 수 없으므로 나가는 길을 둔다. 세션이 사라지면 라우터가 로그인으로 보낸다.
/// 나이 확인 화면과 동의 화면이 같은 모양·같은 길을 쓴다.
class _SignOutButton extends ConsumerWidget {
  const _SignOutButton();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    void signOut() => unawaited(ref.read(authRepositoryProvider).signOut());
    return Semantics(
      container: true,
      button: true,
      label: ConsentPage.signOutLabel,
      onTap: signOut,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: signOut,
          child: SizedBox(
            height: 44,
            child: Center(
              child: Text(
                ConsentPage.signOutLabel,
                style: CoraTextStyles.bodySmall.copyWith(
                  fontWeight: FontWeight.w500,
                  color: context.colors.textSecondary,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _FailedLine extends StatelessWidget {
  const _FailedLine();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Semantics(
        liveRegion: true,
        child: Text(
          ConsentPage.saveFailed,
          textAlign: TextAlign.center,
          style: CoraTextStyles.meta.copyWith(
            color: context.colors.textSecondary,
          ),
        ),
      ),
    );
  }
}

/// 체크 동그라미 + 항목 이름 + (있으면) `보기`. 줄 어디를 눌러도 체크가 바뀌고, `보기`만 문서를 연다.
class _ConsentRow extends StatelessWidget {
  const _ConsentRow({
    required this.rowKey,
    required this.label,
    required this.checked,
    required this.onToggle,
    this.onView,
  });

  final Key rowKey;
  final String label;
  final bool checked;
  final VoidCallback onToggle;
  final VoidCallback? onView;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Container(
      key: rowKey,
      constraints: const BoxConstraints(minHeight: 56),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: c.line)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              container: true,
              checked: checked,
              label: label,
              onTap: onToggle,
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onToggle,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Row(
                      children: [
                        _CheckDot(checked: checked),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            label,
                            style: CoraTextStyles.bodyLarge.copyWith(
                              color: c.text,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (onView != null)
            Semantics(
              button: true,
              label: '$label ${ConsentPage.viewLabel}',
              onTap: onView,
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onView,
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(
                      minWidth: 44,
                      minHeight: 44,
                    ),
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.only(left: 8),
                        child: Text(
                          ConsentPage.viewLabel,
                          style: CoraTextStyles.bodySmall.copyWith(
                            color: c.textSecondary,
                            decoration: TextDecoration.underline,
                            decorationColor: c.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _CheckDot extends StatelessWidget {
  const _CheckDot({required this.checked});

  final bool checked;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: checked ? c.accent : c.surface,
        shape: BoxShape.circle,
        border: checked ? null : Border.all(color: c.line, width: 1.5),
      ),
      child: SizedBox.square(
        dimension: 24,
        child: checked
            ? Center(
                child: CustomPaint(
                  size: const Size.square(14),
                  painter: CoraCheckPainter(c.onAccent),
                ),
              )
            : null,
      ),
    );
  }
}

const double _top = 72;

double _bottomInset(BuildContext context) =>
    MediaQuery.viewPaddingOf(context).bottom > 32
    ? MediaQuery.viewPaddingOf(context).bottom
    : 32;
