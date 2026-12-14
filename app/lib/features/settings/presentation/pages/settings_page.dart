import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/accounts/account_switch_sheet.dart';
import '../../../../core/accounts/account_texts.dart';
import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../auth/domain/auth_repository_provider.dart';
import '../../../auth/presentation/viewmodels/auth_view_model.dart';
import '../../../help/presentation/legal_links.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../notifications/presentation/notification_routes.dart';
import '../../../onboarding/domain/user_role.dart';
import '../../domain/settings_summary.dart';
import '../settings_text.dart';
import '../viewmodels/settings_view_model.dart';

/// 설정(E4). 모양은 캔버스 `NSettings`·`DarkNSettings`를 그대로 따른다. 두 역할이 함께 쓰는 로그인 필요 경로이고,
/// 사장님의 `내 가게`와 크리에이터의 `프로필` 메뉴가 `push`로 연다.
class SettingsPage extends ConsumerStatefulWidget {
  const SettingsPage({super.key});

  @visibleForTesting
  static const cardKey = ValueKey<String>('settings.card');
  @visibleForTesting
  static const switchAccountKey = ValueKey<String>('settings.switchAccount');
  @visibleForTesting
  static const signOutKey = ValueKey<String>('settings.signOut');
  @visibleForTesting
  static const withdrawKey = ValueKey<String>('settings.withdraw');

  /// 줄 하나(제목이 같아도 줄마다 다르다).
  @visibleForTesting
  static ValueKey<String> rowKey(SettingsRowId id) =>
      ValueKey<String>('settings.row.${id.name}');

  @override
  ConsumerState<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends ConsumerState<SettingsPage> {
  SettingsViewModel get _vm => ref.read(settingsViewModelProvider.notifier);

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.splash);
    }
  }

  // 다른 화면을 열고, 돌아오면 요약(알림 수, 정산 계좌, 인스타그램 연결 여부)을 다시 읽는다.
  Future<void> _open(String path) async {
    await context.push(path);
    if (mounted) unawaited(_vm.refresh());
  }

  Future<void> _openPhone() async {
    final changed = await context.push<bool>(AppRoutes.settingsPhone);
    if (!mounted || changed != true) return;
    // 번호는 인증 저장소가 들고 있어 요약을 다시 읽어도 그대로이므로 화면을 직접 다시 그린다.
    setState(() {});
    showCoraToast(context, SettingsText.phoneChanged);
    unawaited(_vm.refresh());
  }

  void _tap(SettingsRowId id) {
    switch (id) {
      case SettingsRowId.role:
        context.go(AppRoutes.role);
      case SettingsRowId.instagram:
        unawaited(_open(AppRoutes.creatorInstagram));
      case SettingsRowId.phone:
        unawaited(_openPhone());
      case SettingsRowId.notifications:
        unawaited(_open(NotificationRoutes.settings));
      case SettingsRowId.wallet:
        unawaited(_open(NotificationRoutes.wallet));
      case SettingsRowId.keep:
        unawaited(_open(AppRoutes.keep));
      case SettingsRowId.help:
        unawaited(context.push(AppRoutes.help));
      case SettingsRowId.legal:
        unawaited(openLegal(ref, context));
    }
  }

  void _openCard(SettingsSummary s) {
    unawaited(
      _open(
        s.role == UserRole.creator
            ? AppRoutes.creatorProfileEditor
            : AppRoutes.storePage,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(settingsViewModelProvider);
    final s = async.value;
    final phone = ref.read(authRepositoryProvider).currentPhone;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            CoraPageHeader(
              title: SettingsText.title,
              onBack: _back,
              extent: 64,
            ),
            Expanded(
              child: s == null
                  ? (async.hasError
                        ? CoraStateView.loadFailed(
                            title: SettingsText.loadFailed,
                            onRetry: () =>
                                ref.invalidate(settingsViewModelProvider),
                          )
                        : const CoraStateView.loading())
                  : SingleChildScrollView(
                      padding: EdgeInsets.only(
                        bottom: 24 + MediaQuery.viewPaddingOf(context).bottom,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _ProfileCard(summary: s, onTap: () => _openCard(s)),
                          for (final section in rowsFor(s, phoneDigits: phone))
                            _Section(section: section, onTap: _tap),
                          _BottomLinks(
                            onSwitchAccount: () =>
                                unawaited(showAccountSwitchSheet(context, ref)),
                            onSignOut: () => unawaited(
                              ref
                                  .read(authViewModelProvider.notifier)
                                  .signOut(),
                            ),
                            onWithdraw: () => unawaited(
                              context.push(AppRoutes.accountDeletion),
                            ),
                          ),
                        ],
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 맨 위 카드(캔버스): 위 4, 좌우 16, 안쪽 14, 둥근 24. 56 원 사진, 이름 17/700, 이름 아래 13, 오른쪽 `프로필 수정` 알약.
class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.summary, required this.onTap});

  final SettingsSummary summary;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
      child: Semantics(
        container: true,
        button: true,
        label: '${summary.card.name}, ${SettingsText.editProfile}',
        onTap: onTap,
        child: ExcludeSemantics(
          child: CoraPressable(
            onTap: onTap,
            child: Container(
              key: SettingsPage.cardKey,
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.xl),
              ),
              child: Row(
                spacing: 12,
                children: [
                  SizedBox.square(
                    dimension: 56,
                    child: ClipOval(
                      child: CoraNetworkPhoto(
                        url: summary.card.photoUrl,
                        background: c.avatarPlaceholder,
                        // 캔버스 `object-position: 50% 20%`.
                        alignment: const Alignment(0, -0.6),
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          summary.card.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: CoraTextStyles.fieldValue.copyWith(
                            fontWeight: FontWeight.w700,
                            color: c.text,
                          ),
                        ),
                        Text(
                          summary.card.subtitle,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: CoraTextStyles.meta.copyWith(
                            color: c.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: c.background,
                      borderRadius: BorderRadius.circular(CoraRadius.pill),
                    ),
                    child: Text(
                      SettingsText.editProfile,
                      style: CoraTextStyles.caption.copyWith(color: c.text),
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

/// 묶음(캔버스): 위 12, 좌우 16. 머리글 12/500(좌우 4, 아래 6) 아래에 둥근 22 목록(위아래 안쪽 4).
class _Section extends StatelessWidget {
  const _Section({required this.section, required this.onTap});

  final SettingsSection section;
  final void Function(SettingsRowId id) onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 6),
            child: Semantics(
              header: true,
              child: Text(
                section.title,
                style: CoraTextStyles.caption.copyWith(color: c.textSecondary),
              ),
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 4),
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: BorderRadius.circular(CoraRadius.panel),
            ),
            child: Column(
              children: [
                for (final row in section.rows)
                  _RowTile(row: row, onTap: () => onTap(row.id)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// 목록의 한 줄(캔버스): 제목 15, 값 13, 오른쪽 16 화살표, 간격 10. 라이트는 최소 48에 안쪽 4/16, 다크는 52에 6/16이다.
class _RowTile extends StatelessWidget {
  const _RowTile({required this.row, required this.onTap});

  final SettingsRow row;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final value = row.value;
    return Semantics(
      container: true,
      button: true,
      label: value == null ? row.title : '${row.title}, $value',
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          // 캔버스 줄은 content-box라 min-height 48/52에 안쪽 4/6이 더해져 그려지는 높이가 56/64다.
          // 그래서 안쪽 여백을 최소 높이 바깥에 둔다.
          child: Padding(
            key: SettingsPage.rowKey(row.id),
            padding: EdgeInsets.symmetric(
              horizontal: 16,
              vertical: dark ? 6 : 4,
            ),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: dark ? 52 : 48),
              child: Row(
                spacing: 10,
                children: [
                  Expanded(
                    child: Text(
                      row.title,
                      style: CoraTextStyles.listLabel.copyWith(color: c.text),
                    ),
                  ),
                  // 값은 제 폭만 차지한다. Flexible로 두면 제목(Expanded)과 남은 폭을 반씩 나눠 가져
                  // 값과 화살표가 줄 가운데에 뜨고 긴 제목이 두 줄로 접힌다.
                  if (value != null)
                    Text(
                      value,
                      style: CoraTextStyles.meta.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  CustomPaint(
                    size: const Size.square(16),
                    painter: _RowChevronPainter(c.iconMuted),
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

/// 줄 오른쪽 화살표: SVG `M9 5l7 7-7 7`(viewBox 24, 선 2.4, 둥근 끝)을 16 칸에 줄여 그린다. 선도 같은 비율로 줄어든다.
class _RowChevronPainter extends CustomPainter {
  const _RowChevronPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4 * k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      Path()
        ..moveTo(9 * k, 5 * k)
        ..lineTo(16 * k, 12 * k)
        ..lineTo(9 * k, 19 * k),
      paint,
    );
  }

  @override
  bool shouldRepaint(_RowChevronPainter old) => old.color != color;
}

/// 아래 가운데 `로그아웃 | 회원 탈퇴`(캔버스): 위 14, 13 `textSecondary`, 안쪽 10·14, 사이에 `|`(`line`).
/// `계정 전환`은 캔버스에 없어서 로그아웃 앞에 같은 모양으로 더했다(소유자 요청 2026-12-14).
class _BottomLinks extends StatelessWidget {
  const _BottomLinks({
    required this.onSwitchAccount,
    required this.onSignOut,
    required this.onWithdraw,
  });

  final VoidCallback onSwitchAccount;
  final VoidCallback onSignOut;
  final VoidCallback onWithdraw;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    Widget link(Key key, String label, VoidCallback onTap) => Semantics(
      container: true,
      button: true,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: Padding(
            key: key,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            child: Text(
              label,
              style: CoraTextStyles.meta.copyWith(color: c.textSecondary),
            ),
          ),
        ),
      ),
    );
    Widget divider() => ExcludeSemantics(
      child: Text(
        SettingsText.divider,
        // 캔버스 `|`는 부모 글자(16)를 그대로 따른다.
        style: CoraTextStyles.bodyLarge.copyWith(
          fontWeight: FontWeight.w400,
          color: c.line,
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Wrap(
        alignment: WrapAlignment.center,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 4,
        children: [
          link(
            SettingsPage.switchAccountKey,
            AccountTexts.switchTitle,
            onSwitchAccount,
          ),
          divider(),
          link(SettingsPage.signOutKey, SettingsText.signOut, onSignOut),
          divider(),
          link(SettingsPage.withdrawKey, SettingsText.withdraw, onWithdraw),
        ],
      ),
    );
  }
}
