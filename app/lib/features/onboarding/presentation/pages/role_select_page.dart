import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/navigation/role_entry.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/ui/cora_logo.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_select_card.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../account_deletion/presentation/widgets/withdraw_link.dart';
import '../../../auth/domain/auth_repository_provider.dart';
import '../../../discovery/presentation/widgets/discovery_toast.dart';
import '../../domain/user_role.dart';
import '../viewmodels/me_view_model.dart';
import '../viewmodels/role_select_view_model.dart';

/// A1 시작 · 역할 선택(NRole / DarkNRole). 카드 두 장(광고주·크리에이터) 중 하나를 고르고 아래
/// 버튼으로 저장한다.
///
/// 저장에 성공하면 그 역할의 홈으로 간다. 실패하면 이 화면에 남아 선택을 그대로 두고 안내를
/// 보여 준다. 내 정보를 불러오지 못했을 때는 화면 전체가 오류와 "다시 시도"다.
class RoleSelectPage extends ConsumerWidget {
  const RoleSelectPage({super.key});

  /// 캔버스에 없는 문구(서버에 닿지 못한 경우). 소유자 확인 전의 임시 문구다.
  static const serverUnreachable = '서버에 연결하지 못했어요.';

  /// 캔버스에 없는 문구(오류 화면의 로그아웃 단추). 소유자 확인 전의 임시 문구다.
  static const signOutLabel = '로그아웃';

  /// 캔버스 A1의 역할 버튼 아래 줄. 누르면 역할이 없는 채로 발견 화면을 읽기만 한다(공통 규칙 23장).
  static const browseFirst = '등록 없이 먼저 둘러보기';

  /// 둘러보기에서 관심·보류·카드 열기처럼 역할이 있어야 하는 동작을 눌러 돌아왔을 때 한 번 보인다
  /// (캔버스에 없는 문구, 설계의 문구).
  static const browseHint = '역할을 고르면 관심을 보낼 수 있어요.';

  /// 캔버스 A1: 위 여백 72, 로고 → 36 → 제목 → 12 → 설명 → 32 → 카드(간격 10).
  static const _top = 72.0;

  /// 카드의 그림자(아래로 20쯤 퍼진다)가 스크롤 영역 끝에서 잘리지 않게 두는 여백.
  static const _scrollBottom = 24.0;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(roleSelectViewModelProvider);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: state.when(
          // 내 정보를 기다리는 동안은 배경만 둔다(라우터가 불러오는 중에는 이 화면을 열지 않는다).
          loading: () => const CoraStateView.loading(),
          error: (_, _) => CoraStateView.loadFailed(
            title: serverUnreachable,
            // 내 정보를 다시 불러오는 동안은 첫 화면에서 기다리고, 결과에 맞는 곳(역할이 없으면
            // 여기, 있으면 홈)으로 라우터가 보낸다. 불러오기가 눈 깜짝할 새 끝나도 같은 길을
            // 지나도록 직접 첫 화면으로 간다. 이 화면의 ViewModel도 함께 비운다. 옛 화면이
            // 사라지는 동안 같은 ViewModel을 새 화면이 이어받으면 지난 오류 상태가 보인다.
            onRetry: () {
              ref.invalidate(meViewModelProvider);
              ref.invalidate(roleSelectViewModelProvider);
              context.go(AppRoutes.splash);
            },
            // 내 정보를 계속 불러오지 못하면 사용자가 이 화면에 갇힌다. 로그아웃하면 세션이
            // 사라져 라우터가 로그인 화면(E1)으로 보낸다. 캔버스에 없는 문구라 소유자
            // 확인 전의 임시 문구다.
            secondaryLabel: signOutLabel,
            onSecondary: () =>
                unawaited(ref.read(authRepositoryProvider).signOut()),
          ),
          data: (s) => _Content(state: s),
        ),
      ),
    );
  }
}

class _Role {
  const _Role(this.role, this.overline, this.title, this.subtitle, this.button);

  final UserRole role;
  final String overline;
  final String title;
  final String subtitle;
  final String button;
}

// [제안] 캔버스 밖(2026-11-26 회의 반영): 일을 맡기는 쪽을 광고주 카드 한 장으로
// 합쳤다. 캔버스 시안에는 카드가 셋이라, 이 카드의 문구는 소유자 확인 뒤 캔버스에 반영한다.
// 버튼 문구는 눌렀을 때 가는 곳이 가게 입구(`storeEntryPath`)라서 기존 가게 카드의 것을 쓴다.
// 회의의 임시 문구 "인플루언서"는 앱 전체의 "크리에이터"와 갈려 쓰지 않는다.
// 제목·설명은 설계 6.3.3(M3) **[제안]**: 광고주는 찾아갈 장소가 있는 가게·팝업으로 좁혀서
// 브랜드·쇼핑몰을 부르지 않는다.
const _advertiserOverline = '일을 맡기는 쪽';
const _advertiserTitle = '내 가게를 알리고 싶어요';
const _advertiserSubtitle = '식당, 카페, 미용실, 공방부터 팝업 스토어까지';
const _advertiserButton = '가게 링크로 시작하기';

const _roles = [
  _Role(
    UserRole.store,
    _advertiserOverline,
    _advertiserTitle,
    _advertiserSubtitle,
    _advertiserButton,
  ),
  _Role(
    UserRole.creator,
    '일을 하는 쪽',
    '콘텐츠를 만들고 싶어요',
    '팔로워가 적어도 누구나 시작할 수 있어요',
    '내 협업 원칙 정하기',
  ),
];

class _Content extends ConsumerStatefulWidget {
  const _Content({required this.state});

  final RoleSelectState state;

  @override
  ConsumerState<_Content> createState() => _ContentState();
}

class _ContentState extends ConsumerState<_Content> {
  /// 둘러보기에서 돌아와 안내를 보이는 중이면 그 안내를 센 번호(0이면 없음). 번호가 달라야 3초를 다시 센다.
  int _hintSerial = 0;

  RoleSelectState get state => widget.state;

  Future<void> _browse() async {
    // 역할이 있어야 하는 동작을 눌러 돌아오면 true를 받는다. 그냥 `역할 고르기`로 돌아오면 안내가 없다.
    final hint = await context.push<bool>(AppRoutes.browse);
    if (!mounted || hint != true) return;
    setState(() => _hintSerial++);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final vm = ref.read(roleSelectViewModelProvider.notifier);
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    final current = _roles.firstWhere((r) => r.role == state.selected);

    final column = Column(
      children: [
        // 카드 목록은 스크롤된다. 글자가 커져도 넘치지 않고, 아래 버튼은 그대로 고정이다.
        // 스크롤 영역이 버튼 위에서 끝나므로 내용이 버튼 밑에 가려지지 않는다.
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.only(
              top: RoleSelectPage._top,
              bottom: RoleSelectPage._scrollBottom,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const CoraLogo(),
                      const SizedBox(height: 36),
                      Text(
                        '어떤 일로\n오셨나요?',
                        style: CoraTextStyles.display.copyWith(color: c.text),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        '고른 역할에 맞는 첫 화면을 보여드려요. 나중에 바꿀 수 있어요.',
                        style: CoraTextStyles.body.copyWith(
                          color: c.textSecondary,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 32),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 10,
                    children: [
                      for (final r in _roles)
                        CoraSelectCard(
                          overline: r.overline,
                          title: r.title,
                          subtitle: r.subtitle,
                          selected: r.role == state.selected,
                          onTap: () => vm.select(r.role),
                        ),
                    ],
                  ),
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
              if (state.saveFailed)
                // 저장에 실패해도 화면을 떠나지 않는다. 버튼을 다시 누르면 다시 저장한다.
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Semantics(
                    liveRegion: true,
                    child: Text(
                      RoleSelectPage.serverUnreachable,
                      textAlign: TextAlign.center,
                      style: CoraTextStyles.meta.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ),
                ),
              CoraPrimaryButton(
                label: current.button,
                onPressed: state.saving ? null : () => _confirm(context, ref),
                // 캔버스(NRole, DarkNRole)의 시작 버튼은 다크에서도 라임이다.
                look: CoraPrimaryButtonLook.accent,
              ),
              // 캔버스: 버튼 아래 6, 높이 44, 글자 14 / 500, 보조 글자색.
              const SizedBox(height: 6),
              Semantics(
                container: true,
                button: true,
                label: RoleSelectPage.browseFirst,
                onTap: _browse,
                child: ExcludeSemantics(
                  child: CoraPressable(
                    onTap: _browse,
                    child: SizedBox(
                      height: 44,
                      child: Center(
                        child: Text(
                          RoleSelectPage.browseFirst,
                          style: CoraTextStyles.bodySmall.copyWith(
                            fontWeight: FontWeight.w500,
                            color: c.textSecondary,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              // 역할을 고르기 전에는 설정에 갈 수 없어서 여기서도 탈퇴할 수 있게 한다(공통 모델 20장).
              const WithdrawLink(),
            ],
          ),
        ),
      ],
    );
    if (_hintSerial == 0) return column;
    return Stack(
      children: [
        Positioned.fill(child: column),
        Positioned(
          top: 12,
          left: 22,
          right: 22,
          child: DiscoveryToastBanner(
            key: ValueKey(_hintSerial),
            message: RoleSelectPage.browseHint,
            onDismiss: () {
              if (mounted) setState(() => _hintSerial = 0);
            },
          ),
        ),
      ],
    );
  }

  Future<void> _confirm(BuildContext context, WidgetRef ref) async {
    await ref.read(roleSelectViewModelProvider.notifier).confirm();
    if (!context.mounted) return;
    final after = ref.read(roleSelectViewModelProvider).value;
    // 저장에 성공했을 때만 홈으로 간다(실패하면 saveFailed가 켜져 있다).
    if (after == null || after.saveFailed || after.saving) return;
    // 저장한 뒤의 내 역할로 간다. 서버의 옛 `BRAND`는 앱이 역할 없음으로 읽어 이 화면에 오고,
    // 광고주 카드를 저장하면 `STORE`가 저장되므로 늘 방금 고른 카드의 역할과 같다.
    context.go(
      AppRoutes.withFromRoleSelect(
        roleHomePath(after.me.role ?? after.selected),
      ),
    );
  }
}
