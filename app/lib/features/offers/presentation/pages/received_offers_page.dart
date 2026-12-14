import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/text/count_and_date_labels.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/ui/cora_bottom_nav.dart';
import '../../../../core/ui/cora_list_row.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_pill_button.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../../core/ui/cora_toast.dart';
import '../../../collaboration/presentation/collaboration_text.dart';
import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../offer_terms/presentation/offer_terms_text.dart';
import '../../../proposals/domain/offer_version.dart' show ProposalParty;
import '../../../proposals/presentation/viewmodels/proposals_view_model.dart';
import '../../../proposals/presentation/widgets/end_reason_sheet.dart';
import '../../../store_browse/presentation/widgets/creator_bottom_nav.dart';
import '../../../store_browse/presentation/widgets/photo_overlays.dart';
import '../../domain/offer_kind.dart';
import '../../domain/received_offer.dart';
import '../received_offers_text.dart';
import '../viewmodels/received_offers_view_model.dart';

/// A6 받은 오퍼(NOfferInbox / DarkNOfferInbox). 새 오퍼는 도착한 순서대로 한 장씩 보여 주고,
/// 거절하면 30초 동안 되돌릴 수 있다. 수락한 오퍼는 `진행 중` 탭에 모인다.
class ReceivedOffersPage extends ConsumerWidget {
  const ReceivedOffersPage({super.key});

  static const title = '받은 오퍼';
  static const activeTab = '진행 중';
  static const proposalBox = '제안함';
  static const badge = '소상공인';
  static const decline = '거절';
  static const accept = '수락하기';
  static const needsInstagram = '인스타그램을 연동하면 수락할 수 있어요';
  static const connectInstagram = '연동하기';
  // [제안] 거절 이유 시트(설계 3.3, F7). 캔버스에 없는 시트라 제목·설명·넷째 선택지를 새로 썼다. 앞의 세
  // 선택지는 협의 종료와 같은 `endReasonLabel`이다.
  static const declineSheetTitle = '오퍼를 거절할까요?';
  static const declineSheetDescription = '이유는 선택이에요. 광고주에게는 보이지 않아요.';
  static const declineWithoutReason = '이유 없이 거절';
  static const declinedTitle = '거절했어요.';
  // [제안] 같은 화면의 거절 시트가 `광고주에게는`이라 상대를 부르는 말을 맞췄다(최종 검토 Minor 5).
  static const declinedBody = '광고주에게는 정중한 거절 알림만 가요. 다음 오퍼를 보여드릴게요.';
  static const undo = '되돌리기';
  static const nextOffer = '다음 오퍼 보기';
  static const acceptedTitle = '수락했어요.';
  static const acceptedBody = '광고주가 결제하면 알려드릴게요.';
  static const confirm = '확인';
  static const noNewOffers = '새 오퍼가 없어요.';
  static const noNewOffersDescription = '가게에 지원하면 오퍼가 도착해요.';
  static const noActive = '아직 진행 중인 협업이 없어요.';
  static const activeLoadFailed = '진행 중인 협업을 불러오지 못했어요.';
  static const alreadyHandled = '이미 처리된 오퍼예요.';
  static const actionFailed = '처리하지 못했어요. 다시 시도해 주세요.';
  static const loadFailed = '받은 오퍼를 불러오지 못했어요.';

  // [제안] 머리 아래 요약 상자(설계 4, F12·F13). 캔버스에 없는 상자라 칸 이름을 새로 썼다. 번 금액은 넣지
  // 않는다(소유자 7-2). 수를 아직 모르거나 못 읽으면 `–`다.
  static const summaryReceived = '받은 오퍼';
  static const summaryActive = '진행 중';
  static const summaryViews = '올린 게시물 조회수';
  static const summaryUnknown = '–';

  static String newTab(int count) => '새 오퍼 $count';

  /// 수락·거절·되돌리기가 막혔을 때 알릴 문구. 서버가 이유를 말해 줬으면 그대로 쓴다(예: 납품일이 너무 가까워 수락할 수
  /// 없어요).
  static String? noticeText(ReceivedOffersState state) =>
      switch (state.notice) {
        ReceivedOffersNotice.alreadyHandled =>
          state.noticeMessage ?? alreadyHandled,
        ReceivedOffersNotice.failed => actionFailed,
        null => null,
      };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // 답하지 못한 문구는 카드 위 본문에 남기지 않고 토스트로 띄운다. 뷰모델이 답을 보내기 시작할 때 notice를 비우므로
    // 같은 문구가 또 나도 매번 뜬다.
    ref.listen(receivedOffersViewModelProvider, (prev, next) {
      final text = next.value == null ? null : noticeText(next.value!);
      final before = prev?.value == null ? null : noticeText(prev!.value!);
      if (text != null && text != before) showCoraToast(context, text);
    });
    final async = ref.watch(receivedOffersViewModelProvider);
    final vm = ref.read(receivedOffersViewModelProvider.notifier);
    return Scaffold(
      body: Stack(
        children: [
          SafeArea(
            bottom: false,
            child: switch (async) {
              AsyncData(:final value) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _Header(
                    newCount: value.waitingCount,
                    tab: value.tab,
                    onTab: vm.selectTab,
                  ),
                  // 두 탭 모두에 있다: 받은 오퍼 수는 `새 오퍼 n`과 같은 수다.
                  _SummaryBox(receivedCount: value.waitingCount),
                  Expanded(
                    child: value.tab == ReceivedOffersTab.newOffers
                        ? _NewTab(state: value, vm: vm)
                        : const _ActiveTab(),
                  ),
                ],
              ),
              AsyncError() => CoraStateView.loadFailed(
                title: loadFailed,
                onRetry: () => ref.invalidate(receivedOffersViewModelProvider),
              ),
              _ => const CoraStateView.loading(),
            },
          ),
          const Align(
            alignment: Alignment.bottomCenter,
            child: CreatorBottomNav(currentIndex: CoraCreatorNavItems.collab),
          ),
        ],
      ),
    );
  }
}

/// 머리: 높이 64, 좌우 16. 왼쪽에 22/900 제목, 오른쪽에 알약 두 개짜리 탭(패딩 4, 사이 2).
class _Header extends StatelessWidget {
  const _Header({
    required this.newCount,
    required this.tab,
    required this.onTab,
  });

  final int newCount;
  final ReceivedOffersTab tab;
  final ValueChanged<ReceivedOffersTab> onTab;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      height: 64,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Flexible(
              child: Text(
                ReceivedOffersPage.title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: CoraTextStyles.title.copyWith(
                  fontSize: 22,
                  letterSpacing: -0.88,
                  height: 1.448,
                  color: c.text,
                ),
              ),
            ),
            const SizedBox(width: 8),
            DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.pill),
              ),
              child: Padding(
                padding: const EdgeInsets.all(4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 2,
                  children: [
                    _TabPill(
                      label: ReceivedOffersPage.newTab(newCount),
                      selected: tab == ReceivedOffersTab.newOffers,
                      onTap: () => onTab(ReceivedOffersTab.newOffers),
                    ),
                    _TabPill(
                      label: ReceivedOffersPage.activeTab,
                      selected: tab == ReceivedOffersTab.active,
                      onTap: () => onTab(ReceivedOffersTab.active),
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

/// 머리 아래 요약 상자(캔버스 밖): `제안함` 줄과 같은 `surface` 둥근 상자에 같은 너비의 칸 셋. 칸마다 수가
/// 위(19/700), 이름이 아래(12/500 보조색)다. 진행 중 수와 조회수 합은 진행 중 탭의 협업 목록에서 읽는다.
class _SummaryBox extends ConsumerWidget {
  const _SummaryBox({required this.receivedCount});

  final int receivedCount;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    // 진행 중 탭이 줄을 그릴 때(AsyncData)만 수를 보인다. 읽는 중이거나 못 읽었으면 `–`라서, 다시 읽다
    // 실패해도 탭의 오류 칸 위에 이전 수가 남지 않는다.
    final list = switch (ref.watch(collaborationListViewModelProvider)) {
      AsyncData(:final value) => value,
      _ => null,
    };
    String count(int? n) =>
        n == null ? ReceivedOffersPage.summaryUnknown : withCommas(n);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.panel),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _SummaryCell(
                label: ReceivedOffersPage.summaryReceived,
                value: count(receivedCount),
              ),
              _SummaryCell(
                label: ReceivedOffersPage.summaryActive,
                value: count(list?.activeCount),
              ),
              _SummaryCell(
                label: ReceivedOffersPage.summaryViews,
                value: count(list?.totalViews),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 요약 상자의 칸 하나. 읽기 프로그램은 `{이름} {수}` 한 마디로 읽는다.
class _SummaryCell extends StatelessWidget {
  const _SummaryCell({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Expanded(
      child: Semantics(
        container: true,
        label: '$label $value',
        child: ExcludeSemantics(
          child: Column(
            spacing: 2,
            children: [
              // 조회수가 커져도 칸을 넘지 않게 줄인다.
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  value,
                  maxLines: 1,
                  style: CoraTextStyles.heading.copyWith(color: c.text),
                ),
              ),
              Text(
                label,
                textAlign: TextAlign.center,
                style: CoraTextStyles.caption.copyWith(color: c.textSecondary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 탭 하나: 패딩 8/14, 13/500. 고른 탭은 `stepPill` 바탕에 작은 그림자(라이트 흰색, 다크 밝은 회색).
class _TabPill extends StatelessWidget {
  const _TabPill({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      selected: selected,
      label: label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: CoraPressable(
          onTap: onTap,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: selected ? c.stepPill : const Color(0x00000000),
              borderRadius: BorderRadius.circular(CoraRadius.pill),
              boxShadow: selected
                  ? CoraShadows.stepPill(c.stepPillShadow)
                  : null,
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Text(
                label,
                maxLines: 1,
                style: CoraTextStyles.label.copyWith(
                  color: selected ? c.onStepPill : c.textSecondary,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 새 오퍼 탭: 카드 영역은 좌우 12, 아래 100(하단 메뉴 위)이다.
class _NewTab extends StatelessWidget {
  const _NewTab({required this.state, required this.vm});

  final ReceivedOffersState state;
  final ReceivedOffersViewModel vm;

  /// `거절`: 먼저 이유 시트를 열고, 고른 이유로 거절한다. 시트 밖을 눌러 닫으면 거절하지 않는다(F7). 거절 뒤에
  /// 묻지 않는 것은 30초 되돌리기 칸과 겹치지 않게 하려서다.
  Future<void> _declineWithReason(BuildContext context) async {
    final reason = await showEndReasonSheet(
      context,
      title: ReceivedOffersPage.declineSheetTitle,
      description: ReceivedOffersPage.declineSheetDescription,
      noReasonLabel: ReceivedOffersPage.declineWithoutReason,
    );
    if (reason == null || !context.mounted) return;
    await vm.decline(reason);
  }

  @override
  Widget build(BuildContext context) {
    final current = state.current;
    final Widget body;
    // F8 빈 상태 카드는 자기 좌우 여백(16)을 가져서 카드 쪽 12 여백을 겹치지 않는다.
    var bare = false;
    if (state.accepted) {
      body = _MessagePanel(
        title: ReceivedOffersPage.acceptedTitle,
        body: ReceivedOffersPage.acceptedBody,
        children: [
          const SizedBox(height: 14),
          CoraPrimaryButton(
            label: ReceivedOffersPage.confirm,
            onPressed: vm.confirmAccepted,
          ),
        ],
      );
    } else if (state.staleVersion != null) {
      // 수락이 막혔다. 카드 자리에 이전 판본 안내(F8)를 보이고, 누르면 새 판본을 읽어 온다.
      bare = true;
      body = Padding(
        padding: const EdgeInsets.only(top: 12),
        child: CoraStateView.staleVersion(
          version: state.staleVersion!,
          onOpen: vm.viewLatestVersion,
        ),
      );
    } else if (current == null) {
      bare = true;
      body = const Padding(
        padding: EdgeInsets.only(top: 12),
        child: CoraStateView.empty(
          title: ReceivedOffersPage.noNewOffers,
          description: ReceivedOffersPage.noNewOffersDescription,
        ),
      );
    } else if (current.canUndoDecline) {
      body = _MessagePanel(
        title: ReceivedOffersPage.declinedTitle,
        body: ReceivedOffersPage.declinedBody,
        children: [
          const SizedBox(height: 6),
          _TextAction(
            label: ReceivedOffersPage.undo,
            underline: true,
            onTap: state.busy ? null : vm.undoDecline,
          ),
          _TextAction(label: ReceivedOffersPage.nextOffer, onTap: vm.nextOffer),
        ],
      );
    } else {
      body = _OfferCard(
        offer: current,
        busy: state.busy,
        onDecline: () => _declineWithReason(context),
        onAccept: vm.accept,
        onConnect: () async {
          await context.push(AppRoutes.creatorInstagram);
          // 연동하고 돌아오면 서버가 `needsInstagram`을 바꿨으므로 카드가 `수락하기`가 된다.
          await vm.refresh();
        },
      );
    }
    return Padding(
      padding: EdgeInsets.fromLTRB(bare ? 0 : 12, 0, bare ? 0 : 12, 100),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [Expanded(child: body)],
      ),
    );
  }
}

/// 오퍼 카드 한 장(캔버스 `article`): 반경 28, 사진 위에 어두운 그라데이션, 왼쪽 위 표지, 아래에
/// 가게·제목·보상·설명·꼬리표, 맨 아래 `거절` / `수락하기`.
class _OfferCard extends ConsumerWidget {
  const _OfferCard({
    required this.offer,
    required this.busy,
    required this.onDecline,
    required this.onAccept,
    required this.onConnect,
  });

  final ReceivedOffer offer;
  final bool busy;
  final VoidCallback onDecline;
  final VoidCallback onAccept;

  /// 인스타그램 연동이 필요한 오퍼의 `연동하기`.
  final VoidCallback onConnect;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final now = ref.watch(clockProvider).now();
    final store = offer.store;
    final neighborhood = (store.neighborhood ?? '').trim();
    final storeLine = neighborhood.isEmpty
        ? store.name
        : '${store.name}, $neighborhood';
    final muted = CoraTextStyles.bodySmall.copyWith(
      fontWeight: FontWeight.w500,
      color: c.onPhotoSecondary,
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
        boxShadow: CoraShadows.offerCard,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(CoraRadius.xxl),
        child: Stack(
          fit: StackFit.expand,
          children: [
            Semantics(
              image: true,
              label: '${store.name}의 대표 사진',
              child: ExcludeSemantics(
                child: CoraNetworkPhoto(
                  url: store.coverPhotoUrl,
                  alignment: const Alignment(0, -0.1),
                  background: c.coverPlaceholder,
                ),
              ),
            ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              height: 480,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      c.photoScrim.withValues(alpha: 0),
                      c.photoScrim.withValues(alpha: 0.6),
                      c.photoScrim.withValues(alpha: 0.9),
                    ],
                    stops: const [0, 0.4, 1],
                  ),
                ),
              ),
            ),
            Positioned(
              left: 14,
              top: 14,
              // 입찰은 도착한 때 대신 답할 기한을 말한다(설계 5.5).
              child: PhotoChip(
                offer.kind == OfferKind.bid
                    ? bidBadge(offer.respondDueAt, now)
                    : '${ReceivedOffersPage.badge} · ${arrivedAgo(offer.receivedAt, now)}',
              ),
            ),
            Positioned(
              left: 20,
              right: 20,
              bottom: 92,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                spacing: 10,
                children: [
                  Text(storeLine, style: muted),
                  Text(
                    '${formatLabel(offer.terms.format)} 1편을\n부탁했어요',
                    style: CoraTextStyles.display.copyWith(
                      fontSize: 30,
                      letterSpacing: -1.5,
                      height: 1.15,
                      color: c.onPhoto,
                    ),
                  ),
                  Text(
                    offerRewardHeadline(
                      offer.terms.reward,
                      offer.terms.countUnit,
                    ),
                    style: CoraTextStyles.bodyLarge.copyWith(
                      fontSize: 20,
                      fontWeight: FontWeight.w900,
                      color: c.accent,
                    ),
                  ),
                  // 보상 아래 한 줄. 날짜가 없으면(결제 후 14일) 줄이 없다.
                  if (offer.terms.deliveryDueDate != null)
                    Text(
                      offerDeliveryLine(offer.terms.deliveryDueDate!),
                      style: muted.copyWith(color: c.onPhoto),
                    ),
                  Text(
                    offerDescription(offer.terms, offer.storeIntro),
                    style: muted.copyWith(
                      fontWeight: FontWeight.w400,
                      height: 1.55,
                    ),
                  ),
                  Wrap(
                    spacing: 12,
                    children: [
                      for (final tag in offerTags(offer))
                        Text(tag, style: muted),
                    ],
                  ),
                  if (offer.needsInstagram)
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        ReceivedOffersPage.needsInstagram,
                        style: muted.copyWith(color: c.onPhoto),
                      ),
                    ),
                ],
              ),
            ),
            Positioned(
              left: 16,
              right: 16,
              bottom: 16,
              child: Row(
                spacing: 10,
                children: [
                  Expanded(
                    child: CoraPillButton(
                      label: ReceivedOffersPage.decline,
                      onPressed: busy ? null : onDecline,
                      background: c.onPhoto.withValues(alpha: 0.18),
                      foreground: c.onPhoto,
                      textStyle: CoraTextStyles.bodyLarge,
                    ),
                  ),
                  Expanded(
                    child: CoraPillButton(
                      label: offer.needsInstagram
                          ? ReceivedOffersPage.connectInstagram
                          : ReceivedOffersPage.accept,
                      onPressed: busy
                          ? null
                          : (offer.needsInstagram ? onConnect : onAccept),
                      background: c.accent,
                      foreground: c.onAccent,
                      textStyle: CoraTextStyles.button,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 카드 자리에 놓이는 안내 칸(캔버스 거절 후 칸): 반경 28, `surface` 바탕, 좌우 28, 가운데 정렬,
/// 제목 24/900, 설명 15 줄 높이 1.6 보조색. 캔버스에는 거절 후 칸만 있고, 수락 후와 빈 목록은 같은 모양을 쓴다.
class _MessagePanel extends StatelessWidget {
  const _MessagePanel({
    this.title,
    required this.body,
    this.children = const [],
  });

  final String? title;
  final String body;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      liveRegion: true,
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: c.surface,
          borderRadius: BorderRadius.circular(CoraRadius.xxl),
        ),
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                if (title != null)
                  Text(
                    title!,
                    style: CoraTextStyles.title.copyWith(
                      fontSize: 24,
                      letterSpacing: -0.96,
                      height: 1.448,
                      color: c.text,
                    ),
                  ),
                Text(
                  body,
                  style: CoraTextStyles.body.copyWith(color: c.textSecondary),
                ),
                ...children,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 안내 칸 안의 글자 버튼(캔버스 `되돌리기`): 높이 44, 14/500, 왼쪽 정렬.
class _TextAction extends StatelessWidget {
  const _TextAction({
    required this.label,
    required this.onTap,
    this.underline = false,
  });

  final String label;
  final VoidCallback? onTap;
  final bool underline;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Align(
      alignment: Alignment.centerLeft,
      child: Semantics(
        container: true,
        button: true,
        enabled: onTap != null,
        label: label,
        onTap: onTap,
        child: ExcludeSemantics(
          child: CoraPressable(
            onTap: onTap,
            child: SizedBox(
              height: 44,
              child: Align(
                alignment: Alignment.centerLeft,
                widthFactor: 1,
                child: Text(
                  label,
                  style: CoraTextStyles.bodySmall.copyWith(
                    fontWeight: FontWeight.w500,
                    color: underline ? c.text : c.textSecondary,
                    decoration: underline ? TextDecoration.underline : null,
                    decorationColor: c.text,
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 진행 중 탭: 수락한 오퍼가 만든 협업의 가게 줄. 설명은 단계에 따라 `결제를 기다리고 있어요` /
/// `방문하고 촬영해 주세요 · {기한}까지` / `집계 중 · {n}일 남음`이고, 누르면 협업 진행(A7)이 열린다.
///
/// 서버는 통합 2 전까지 브랜드 협업도 내려 준다. 그 줄을 열 화면이 없어서 뷰모델이 가게 오퍼 줄만 남긴다.
class _ActiveTab extends ConsumerWidget {
  const _ActiveTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(collaborationListViewModelProvider);
    final now = ref.watch(clockProvider).now();
    final rows = async.value?.rows;
    final Widget content = switch (async) {
      AsyncData() when rows!.isEmpty => const Padding(
        padding: EdgeInsets.only(top: 12),
        child: CoraStateView.empty(title: ReceivedOffersPage.noActive),
      ),
      AsyncData() => Column(
        children: [
          for (final collaboration in rows!)
            CoraListRow(
              photoUrl: collaboration.counterpartPhotoUrl,
              title: collaboration.counterpartName,
              subtitle: activeRowSubtitle(collaboration, now),
              onTap: () async {
                await context.push(
                  AppRoutes.creatorCollaboration(collaboration.id),
                );
                // A7에서 제출하거나 그만두고 돌아오면 줄이 낡을 수 있다.
                ref.invalidate(collaborationListViewModelProvider);
              },
            ),
        ],
      ),
      AsyncError() => CoraStateView.loadFailed(
        title: ReceivedOffersPage.activeLoadFailed,
        onRetry: () => ref.invalidate(collaborationListViewModelProvider),
      ),
      _ => const CoraStateView.loading(),
    };
    return ListView(
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 112),
      children: [const _ProposalBoxRow(), content],
    );
  }
}

/// 진행 중 탭 맨 위 `제안함` 줄(캔버스 밖): `surface` 둥근 줄에 이름 15/700과 오른쪽 숫자(내가 응답할 차례의 수,
/// 있으면 라임 알약) · `›`. 누르면 제안함(F3)이 열린다. 수는 제안함을 읽기 전에는 보이지 않는다.
class _ProposalBoxRow extends ConsumerWidget {
  const _ProposalBoxRow();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final count = ref.watch(
      proposalsViewModelProvider(
        ProposalParty.creator,
      ).select((a) => a.value?.myTurnCount),
    );
    void open() async {
      await context.push(AppRoutes.creatorProposals);
      // 제안함에서 답하고 돌아오면 수가 낡을 수 있다.
      ref.invalidate(proposalsViewModelProvider);
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
      child: Semantics(
        container: true,
        button: true,
        label: count == null
            ? ReceivedOffersPage.proposalBox
            : '${ReceivedOffersPage.proposalBox}, 내가 응답할 차례 $count',
        onTap: open,
        child: ExcludeSemantics(
          child: CoraPressable(
            onTap: open,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: c.surface,
                borderRadius: BorderRadius.circular(CoraRadius.panel),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 14,
                ),
                child: Row(
                  spacing: 8,
                  children: [
                    Expanded(
                      child: Text(
                        ReceivedOffersPage.proposalBox,
                        style: CoraTextStyles.buttonMedium.copyWith(
                          fontWeight: FontWeight.w700,
                          color: c.text,
                        ),
                      ),
                    ),
                    if (count != null)
                      DecoratedBox(
                        decoration: BoxDecoration(
                          color: count > 0 ? c.accent : c.quietSelected,
                          borderRadius: BorderRadius.circular(CoraRadius.pill),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          child: Text(
                            '$count',
                            style: CoraTextStyles.caption.copyWith(
                              color: count > 0 ? c.onAccent : c.textSecondary,
                            ),
                          ),
                        ),
                      ),
                    Text(
                      '›',
                      style: CoraTextStyles.bodyLarge.copyWith(
                        color: c.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
