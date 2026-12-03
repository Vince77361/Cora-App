import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/navigation/app_routes.dart';
import '../../../../core/theme/cora_colors.dart';
import '../../../../core/theme/cora_shadows.dart';
import '../../../../core/theme/cora_shapes.dart';
import '../../../../core/theme/cora_text_styles.dart';
import '../../../../core/time/clock.dart';
import '../../../../core/time/kst.dart';
import '../../../../core/ui/cora_field_box.dart';
import '../../../../core/ui/cora_network_photo.dart';
import '../../../../core/ui/cora_page_header.dart';
import '../../../../core/ui/cora_pressable.dart';
import '../../../../core/ui/cora_primary_button.dart';
import '../../../../core/ui/cora_state_view.dart';
import '../../../keep/presentation/widgets/keep_toast.dart';
import '../edit_profile_text.dart';
import '../viewmodels/edit_profile_view_model.dart';
import '../widgets/available_from_sheet.dart';
import '../widgets/fee_band_sheet.dart';
import '../widgets/tag_sheets.dart';

/// 크리에이터 프로필 수정(E6). 모양은 캔버스 `NEditProfile`·`DarkNEditProfile`을 그대로 따른다.
///
/// 바뀐 칸만 서버에 보내고(`PATCH /creators/me`), 저장하면 `true`를 돌려주며 닫힌다. 바뀐 것이 없으면 보내지 않고 바로
/// 닫힌다(돌려주는 값 없음). 앱 안에서 `push`로만 열린다(설정의 프로필 줄).
class EditProfilePage extends ConsumerStatefulWidget {
  const EditProfilePage({super.key});

  // 소개 글 길이와 활동명 길이. 서버의 한도와 같다(만들기 화면과 같은 값).
  static const bioMaxLength = 100;
  static const nameMaxLength = 20;

  @visibleForTesting
  static const nameKey = ValueKey<String>('editProfile.name');
  @visibleForTesting
  static const bioKey = ValueKey<String>('editProfile.bio');
  @visibleForTesting
  static const tagsKey = ValueKey<String>('editProfile.tags');
  @visibleForTesting
  static const feeKey = ValueKey<String>('editProfile.fee');
  @visibleForTesting
  static const availableKey = ValueKey<String>('editProfile.available');
  @visibleForTesting
  static const saveKey = ValueKey<String>('editProfile.save');
  @visibleForTesting
  static const avatarKey = ValueKey<String>('editProfile.avatar');
  @visibleForTesting
  static const cameraKey = ValueKey<String>('editProfile.camera');
  @visibleForTesting
  static const tagFieldKey = AddTagSheet.fieldKey;

  @override
  ConsumerState<EditProfilePage> createState() => _EditProfilePageState();
}

class _EditProfilePageState extends ConsumerState<EditProfilePage> {
  final _name = TextEditingController();
  final _bio = TextEditingController();

  // 서버에서 읽은 지금 값으로 칸을 한 번만 채운다. 그 뒤의 글자는 사람이 쓴 것이라 덮지 않는다.
  var _filled = false;

  EditProfileViewModel get _vm =>
      ref.read(editProfileViewModelProvider.notifier);

  @override
  void initState() {
    super.initState();
    ref.listenManual(
      editProfileViewModelProvider,
      (_, next) => _fill(next.value),
      fireImmediately: true,
    );
  }

  void _fill(EditProfileState? s) {
    if (_filled || s == null) return;
    _filled = true;
    _name.text = s.displayName;
    _bio.text = s.bio;
  }

  @override
  void dispose() {
    _name.dispose();
    _bio.dispose();
    super.dispose();
  }

  void _back() {
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(AppRoutes.creator);
    }
  }

  DateTime get _today => kstDate(ref.read(clockProvider).now());

  Future<void> _pickPhoto() async {
    final message = await _vm.pickPhoto();
    if (message != null && mounted) showKeepToast(context, message);
  }

  Future<void> _addTag() async {
    final tag = await showAddTagSheet(context);
    if (tag != null && mounted) _vm.addTag(tag);
  }

  Future<void> _removeTag(String tag) async {
    final remove = await showRemoveTagSheet(context);
    if (remove == true && mounted) _vm.removeTag(tag);
  }

  // 원칙 꼬리표와 협업 원칙이 없는 희망 제작비는 협업 원칙(09)에서 바뀐다. 돌아오면 원칙이 만든 값을 다시 읽는다.
  Future<void> _openPrinciples() async {
    await context.push(AppRoutes.creatorPrinciples, extra: AppRoutes.stacked);
    if (mounted) await _vm.reloadPrinciples();
  }

  Future<void> _pickFee(EditProfileState s) async {
    if (!s.hasPrinciples) {
      await _openPrinciples();
      return;
    }
    final band = await showFeeBandSheet(context, selected: s.feeBand);
    if (band != null && mounted) _vm.setFeeBand(band);
  }

  Future<void> _pickAvailable(EditProfileState s) async {
    final picked = await showAvailableFromSheet(
      context,
      today: _today,
      initial: s.availableFrom,
    );
    if (picked != null && mounted) _vm.setAvailableFrom(picked.date);
  }

  Future<void> _save() async {
    FocusManager.instance.primaryFocus?.unfocus();
    final outcome = await _vm.save();
    if (!mounted) return;
    switch (outcome.result) {
      case EditProfileResult.saved:
        _leave(true);
      case EditProfileResult.unchanged:
        _leave(false);
      case EditProfileResult.failed:
        showKeepToast(context, outcome.message ?? EditProfileText.saveFailed);
    }
  }

  void _leave(bool saved) {
    if (context.canPop()) {
      context.pop(saved);
    } else {
      context.go(AppRoutes.creator);
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(editProfileViewModelProvider);
    final s = async.value;
    final bottom = math.max(32.0, MediaQuery.viewPaddingOf(context).bottom);
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(
          children: [
            // 캔버스 머리글: 높이 64, 좌우 8.
            CoraPageHeader(
              title: EditProfileText.title,
              onBack: _back,
              extent: 64,
            ),
            if (s == null)
              Expanded(
                child: async.hasError
                    ? CoraStateView.loadFailed(
                        title: EditProfileText.loadFailed,
                        onRetry: () =>
                            ref.invalidate(editProfileViewModelProvider),
                      )
                    : const CoraStateView.loading(),
              )
            else ...[
              Expanded(
                child: SingleChildScrollView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Column(
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: _Avatar(
                          photo: s.photo?.bytes,
                          photoUrl: s.original.photoUrl,
                          onPick: _pickPhoto,
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          spacing: 10,
                          children: [
                            CoraFieldBox(
                              fieldKey: EditProfilePage.nameKey,
                              label: EditProfileText.nameLabel,
                              controller: _name,
                              onChanged: _vm.setDisplayName,
                              maxLength: EditProfilePage.nameMaxLength,
                              textInputAction: TextInputAction.next,
                            ),
                            CoraFieldBox(
                              fieldKey: EditProfilePage.bioKey,
                              label: EditProfileText.bioLabel,
                              controller: _bio,
                              onChanged: _vm.setBio,
                              maxLength: EditProfilePage.bioMaxLength,
                              keyboardType: TextInputType.multiline,
                              textInputAction: TextInputAction.newline,
                              minLines: 3,
                              maxLines: 3,
                              // 캔버스 textarea: 15에 줄 높이 1.55.
                              valueStyle: CoraTextStyles.body.copyWith(
                                height: 1.55,
                              ),
                            ),
                            _TagsBox(
                              boxKey: EditProfilePage.tagsKey,
                              tags: s.visibleTags,
                              customTags: s.customTags,
                              canAdd: s.canAddTag,
                              onAdd: _addTag,
                              onCustomTap: _removeTag,
                              onPrincipleTap: _openPrinciples,
                            ),
                            IntrinsicHeight(
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                spacing: 10,
                                children: [
                                  Expanded(
                                    child: _ValueBox(
                                      boxKey: EditProfilePage.feeKey,
                                      label: EditProfileText.feeLabel,
                                      value: feeValueLabel(s.feeBand),
                                      muted: s.feeBand == null,
                                      onTap: () => _pickFee(s),
                                    ),
                                  ),
                                  Expanded(
                                    child: _ValueBox(
                                      boxKey: EditProfilePage.availableKey,
                                      label: EditProfileText.availableLabel,
                                      value: availableFromLabel(
                                        s.availableFrom,
                                        _today,
                                      ),
                                      onTap: () => _pickAvailable(s),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              // 캔버스 아래 고정 단추: 좌우 16, 아래 32. 다크에서도 라임(`accent`/`onAccent`)이다.
              Padding(
                padding: EdgeInsets.fromLTRB(16, 0, 16, bottom),
                child: KeyedSubtree(
                  key: EditProfilePage.saveKey,
                  child: CoraPrimaryButton(
                    label: EditProfileText.save,
                    look: CoraPrimaryButtonLook.accent,
                    // 저장하는 동안은 다시 누르지 못한다.
                    onPressed: s.saving ? null : _save,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// 맨 위 원형 사진(캔버스): 104 원, 오른쪽 아래에 36 둥근 `사진 바꾸기` 버튼. 사진을 누르거나 버튼을 누르면 고른다.
class _Avatar extends StatelessWidget {
  const _Avatar({
    required this.photo,
    required this.photoUrl,
    required this.onPick,
  });

  final Uint8List? photo;
  final String? photoUrl;
  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox(
      key: EditProfilePage.avatarKey,
      width: 104,
      height: 104,
      child: Stack(
        children: [
          Positioned.fill(
            child: Semantics(
              image: true,
              label: EditProfileText.currentPhoto,
              child: ExcludeSemantics(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  excludeFromSemantics: true,
                  onTap: onPick,
                  child: ClipOval(
                    child: ColoredBox(
                      color: c.avatarPlaceholder,
                      child: photo == null
                          ? CoraNetworkPhoto(
                              url: photoUrl,
                              background: c.avatarPlaceholder,
                              // 캔버스 `object-position: 50% 20%`.
                              alignment: const Alignment(0, -0.6),
                            )
                          : Image.memory(
                              photo!,
                              fit: BoxFit.cover,
                              alignment: const Alignment(0, -0.6),
                              gaplessPlayback: true,
                              errorBuilder: (context, error, stack) =>
                                  const SizedBox.expand(),
                            ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            right: 0,
            bottom: 0,
            child: Semantics(
              container: true,
              button: true,
              label: EditProfileText.changePhoto,
              onTap: onPick,
              child: ExcludeSemantics(
                child: CoraPressable(
                  onTap: onPick,
                  child: SizedBox.square(
                    key: EditProfilePage.cameraKey,
                    dimension: 36,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: c.avatarEditButton,
                        shape: BoxShape.circle,
                        boxShadow: CoraShadows.avatarEdit(c.avatarEditShadow),
                      ),
                      child: Center(
                        child: CustomPaint(
                          size: const Size.square(18),
                          painter: _CameraPainter(c.text),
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

/// `잘 만드는 콘텐츠` 칸: 라벨 아래에 꼬리표가 가로 12, 세로 4 간격으로 놓이고 끝에 `+ 추가`가 있다. 자유 꼬리표를
/// 누르면 지울지 묻고, 원칙 꼬리표를 누르면 협업 원칙으로 간다.
class _TagsBox extends StatelessWidget {
  const _TagsBox({
    required this.boxKey,
    required this.tags,
    required this.customTags,
    required this.canAdd,
    required this.onAdd,
    required this.onCustomTap,
    required this.onPrincipleTap,
  });

  final Key boxKey;

  /// 보이는 순서의 꼬리표(자유가 앞, 원칙이 뒤).
  final List<String> tags;
  final List<String> customTags;
  final bool canAdd;
  final VoidCallback onAdd;
  final ValueChanged<String> onCustomTap;
  final VoidCallback onPrincipleTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return DecoratedBox(
      key: boxKey,
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(CoraRadius.field),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              EditProfileText.tagsLabel,
              style: CoraTextStyles.fieldLabel.copyWith(color: c.textSecondary),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                for (final tag in tags)
                  _TagButton(
                    label: tagLabel(tag),
                    color: c.text,
                    onTap: customTags.contains(tag)
                        ? () => onCustomTap(tag)
                        : onPrincipleTap,
                  ),
                if (canAdd)
                  _TagButton(
                    label: EditProfileText.addTag,
                    color: c.textSecondary,
                    onTap: onAdd,
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TagButton extends StatelessWidget {
  const _TagButton({
    required this.label,
    required this.color,
    required this.onTap,
  });

  final String label;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: Text(
          label,
          style: CoraTextStyles.buttonMedium.copyWith(color: color),
        ),
      ),
    );
  }
}

/// 두 칸 나란히 놓이는 값 칸(`희망 제작비`, `가능한 시작일`). 캔버스 칸과 같은 모양이고 누르면 고르는 시트가 열린다.
class _ValueBox extends StatelessWidget {
  const _ValueBox({
    required this.boxKey,
    required this.label,
    required this.value,
    required this.onTap,
    this.muted = false,
  });

  final Key boxKey;
  final String label;
  final String value;

  /// 아직 정하지 못한 값(`정하기`)은 보조 색이다.
  final bool muted;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      container: true,
      button: true,
      onTap: onTap,
      child: CoraPressable(
        onTap: onTap,
        child: DecoratedBox(
          key: boxKey,
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(CoraRadius.field),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: CoraTextStyles.fieldLabel.copyWith(
                    color: c.textSecondary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  value,
                  style: CoraTextStyles.bodyLarge.copyWith(
                    fontWeight: FontWeight.w400,
                    color: muted ? c.textSecondary : c.text,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 캔버스의 카메라 아이콘: viewBox 24, 두께 2, `M4 8h3l2-3h6l2 3h3v11H4z`와 중심 (12,13) 반지름 3.5 원.
class _CameraPainter extends CustomPainter {
  const _CameraPainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeJoin = StrokeJoin.round;
    final body = Path()
      ..moveTo(4 * k, 8 * k)
      ..relativeLineTo(3 * k, 0)
      ..relativeLineTo(2 * k, -3 * k)
      ..relativeLineTo(6 * k, 0)
      ..relativeLineTo(2 * k, 3 * k)
      ..relativeLineTo(3 * k, 0)
      ..lineTo(23 * k, 19 * k)
      ..lineTo(4 * k, 19 * k)
      ..close();
    canvas.drawPath(body, paint);
    canvas.drawCircle(Offset(12 * k, 13 * k), 3.5 * k, paint);
  }

  @override
  bool shouldRepaint(_CameraPainter old) => old.color != color;
}
