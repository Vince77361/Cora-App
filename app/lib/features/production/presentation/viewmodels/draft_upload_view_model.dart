import 'dart:async';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../auth/domain/current_user_provider.dart';
import '../../../collaboration/presentation/collaboration_text.dart'
    show actionFailedMessage;
import '../../../collaboration/presentation/viewmodels/collaboration_list_view_model.dart';
import '../../../collaboration/presentation/viewmodels/collaboration_view_model.dart';
import '../../domain/draft_media_picker.dart';
import '../../domain/draft_overview.dart';
import '../../domain/draft_upload_session.dart';
import '../../domain/draft_uploader.dart';
import '../../domain/production_repository.dart';
import '../production_text.dart';

/// 서버 한도(`production-rules.ts`)와 같다. 앱에서 먼저 막아 올리기 전에 안내한다.
const maxDraftVideoBytes = 314572800;
const maxDraftVideoSeconds = 180;
const maxDraftPhotos = 10;
const maxDraftPhotoBytes = 5 * 1024 * 1024;
const maxBlogBodyChars = 5000;

/// 편 하나에서 고른 것. 영상은 [video], 카드뉴스는 [photos], 블로그는 [body]와 선택 [photos]다.
class PieceDraft {
  const PieceDraft({
    required this.pieceIndex,
    this.video,
    this.photos = const [],
    this.body = '',
    this.error,
  });

  final int pieceIndex;
  final PickedVideo? video;
  final List<PickedDraftPhoto> photos;
  final String body;

  /// 고르자마자 나온 오류(형식, 크기, 길이, 장 수).
  final String? error;

  int get bodyLength => body.runes.length;

  bool ready(DraftFormat format) => switch (format) {
    DraftFormat.video => video != null && error == null,
    DraftFormat.cardNews => photos.isNotEmpty && error == null,
    DraftFormat.blog =>
      body.trim().isNotEmpty && bodyLength <= maxBlogBodyChars && error == null,
  };

  PieceDraft copyWith({
    PickedVideo? video,
    bool clearVideo = false,
    List<PickedDraftPhoto>? photos,
    String? body,
    String? error,
    bool clearError = false,
  }) => PieceDraft(
    pieceIndex: pieceIndex,
    video: clearVideo ? null : (video ?? this.video),
    photos: photos ?? this.photos,
    body: body ?? this.body,
    error: clearError ? null : (error ?? this.error),
  );
}

enum UploadPhase { picking, uploading, paused, failed, completing, done }

class DraftUploadState {
  const DraftUploadState({
    required this.overview,
    required this.pieces,
    this.phase = UploadPhase.picking,
    this.draftId,
    this.version,
    this.sent = const {},
    this.total = const {},
    this.notice,
    this.completedDraftId,
    this.busy = false,
  });

  final DraftOverview overview;
  final List<PieceDraft> pieces;
  final UploadPhase phase;

  /// 올리기를 시작한 뒤의 판본. 시작 전에는 null이다.
  final String? draftId;
  final int? version;

  /// 파일 id마다 서버가 받았다고 확인한 바이트와 전체 바이트.
  final Map<String, int> sent;
  final Map<String, int> total;
  final String? notice;

  /// 제출까지 끝난 판본 id. 이 값이 생기면 화면이 14로 간다.
  final String? completedDraftId;
  final bool busy;

  int get nextVersion => version ?? overview.nextVersion;

  bool get started => draftId != null;

  /// 고른 것을 보인다. 올리다 만 판본을 기기에 남은 파일로 이어 올리는 중이면 고른 것이 없어 진행만 보인다.
  bool get showsPicks =>
      !started ||
      pieces.any(
        (p) => p.video != null || p.photos.isNotEmpty || p.body.isNotEmpty,
      );

  /// 올리기를 시작했고 아직 끝나지 않았다(떠나면 확인이 필요하다).
  bool get inProgress =>
      started && phase != UploadPhase.done && phase != UploadPhase.picking;

  bool get allReady =>
      pieces.isNotEmpty && pieces.every((p) => p.ready(overview.format));

  bool get canStart => phase == UploadPhase.picking && !busy && allReady;

  int get percent {
    final all = total.values.fold<int>(0, (a, b) => a + b);
    if (all == 0) return 0;
    final done = sent.values.fold<int>(0, (a, b) => a + b);
    return (done * 100 ~/ all).clamp(0, 100);
  }

  DraftUploadState copyWith({
    List<PieceDraft>? pieces,
    UploadPhase? phase,
    String? draftId,
    int? version,
    Map<String, int>? sent,
    Map<String, int>? total,
    String? notice,
    bool clearNotice = false,
    String? completedDraftId,
    bool? busy,
    DraftOverview? overview,
  }) => DraftUploadState(
    overview: overview ?? this.overview,
    pieces: pieces ?? this.pieces,
    phase: phase ?? this.phase,
    draftId: draftId ?? this.draftId,
    version: version ?? this.version,
    sent: sent ?? this.sent,
    total: total ?? this.total,
    notice: clearNotice ? null : (notice ?? this.notice),
    completedDraftId: completedDraftId ?? this.completedDraftId,
    busy: busy ?? this.busy,
  );
}

/// 14에서 이어지는 초안 올리기의 상태. 협업마다 하나이고 화면을 떠나면 버린다.
final draftUploadViewModelProvider = AsyncNotifierProvider.autoDispose
    .family<DraftUploadViewModel, DraftUploadState, String>(
      DraftUploadViewModel.new,
      retry: (_, _) => null,
    );

class DraftUploadViewModel extends AsyncNotifier<DraftUploadState> {
  DraftUploadViewModel(this.collaborationId);

  final String collaborationId;

  ProductionRepository get _repo => ref.read(productionRepositoryProvider);
  DraftUploader get _uploader => ref.read(draftUploaderProvider);
  DraftMediaPicker get _picker => ref.read(draftMediaPickerProvider);
  DraftUploadSessionStore get _sessions =>
      ref.read(draftUploadSessionStoreProvider);

  /// 올리는 중인 파일 id → 기기 경로(앱을 껐다 켜면 [_sessions]에서 되살린다).
  Map<String, String> _files = const {};
  Set<String> _done = {};
  int _run = 0;
  bool _disposed = false;

  @override
  Future<DraftUploadState> build() async {
    ref.watch(currentUserIdProvider);
    ref.onDispose(() => _disposed = true);
    final overview = await _repo.fetchOverview(collaborationId);
    final initial = DraftUploadState(
      overview: overview,
      pieces: [
        for (var i = 1; i <= overview.pieces; i++) PieceDraft(pieceIndex: i),
      ],
    );
    final stored = overview.uploading;
    if (stored != null) {
      final session = await _sessions.read(stored.draftId);
      if (session != null && await _allExist(session.files.values)) {
        // 올리다 만 판본을 기기에 남은 파일로 이어 올린다(앱을 껐다 켠 경우).
        unawaited(Future<void>.microtask(() => _resumeStored(stored, session)));
      } else if (session != null) {
        await _sessions.clear(stored.draftId);
      }
    }
    return initial;
  }

  static Future<bool> _allExist(Iterable<String> paths) async {
    for (final p in paths) {
      if (!await File(p).exists()) return false;
    }
    return true;
  }

  // ---- 고르기 ----

  void _setPiece(int pieceIndex, PieceDraft Function(PieceDraft p) change) {
    final s = state.value;
    if (s == null || s.phase != UploadPhase.picking) return;
    state = AsyncData(
      s.copyWith(
        pieces: [
          for (final p in s.pieces)
            if (p.pieceIndex == pieceIndex) change(p) else p,
        ],
        clearNotice: true,
      ),
    );
  }

  /// `영상 고르기`. 형식, 300MB, 180초를 올리기 전에 먼저 본다.
  Future<void> pickVideo(int pieceIndex) async {
    final picked = await _picker.pickVideo();
    if (picked == null || !ref.mounted) return;
    final error = _videoError(picked);
    _setPiece(
      pieceIndex,
      (p) => error == null
          ? p.copyWith(video: picked, clearError: true)
          : p.copyWith(clearVideo: true, error: error),
    );
  }

  static String? _videoError(PickedVideo v) {
    if (videoContentTypeOfName(v.path) == null) return DraftTexts.videoFormat;
    if (v.sizeBytes > maxDraftVideoBytes) return DraftTexts.videoTooBig;
    final d = v.duration;
    if (d == null) return DraftTexts.videoUnreadable;
    // 올림해서 센다: 180.2초도 3분을 넘은 것이다.
    final seconds = (d.inMilliseconds / 1000).ceil();
    if (seconds > maxDraftVideoSeconds) return DraftTexts.videoTooLong;
    return null;
  }

  /// `사진 고르기`. 한 편에 10장까지, 한 장 5MB까지.
  Future<void> pickPhotos(int pieceIndex) async {
    final picked = await _picker.pickPhotos();
    if (picked.isEmpty || !ref.mounted) return;
    final error = _photosError(picked);
    _setPiece(
      pieceIndex,
      (p) => error == null
          ? p.copyWith(photos: picked, clearError: true)
          : p.copyWith(error: error),
    );
  }

  static String? _photosError(List<PickedDraftPhoto> photos) {
    if (photos.length > maxDraftPhotos) return DraftTexts.tooManyPhotos;
    for (final p in photos) {
      if (photoContentTypeOfName(p.path) == null) return DraftTexts.photoFormat;
      if (p.sizeBytes > maxDraftPhotoBytes) return DraftTexts.photoTooBig;
    }
    return null;
  }

  void clearPhotos(int pieceIndex) => _setPiece(
    pieceIndex,
    (p) => p.copyWith(photos: const [], clearError: true),
  );

  /// 블로그 본문. 5,000자(보이는 글자)를 넘는 부분은 잘라 낸다.
  void setBody(int pieceIndex, String text) {
    final clipped = text.runes.length > maxBlogBodyChars
        ? String.fromCharCodes(text.runes.take(maxBlogBodyChars))
        : text;
    _setPiece(pieceIndex, (p) => p.copyWith(body: clipped));
  }

  // ---- 올리기 ----

  List<PieceManifest> _manifestOf(DraftUploadState s) => [
    for (final p in s.pieces)
      switch (s.overview.format) {
        DraftFormat.video => PieceManifest(
          pieceIndex: p.pieceIndex,
          durationSec: (p.video!.duration!.inMilliseconds / 1000).ceil(),
          files: [
            FileManifest(
              contentType: videoContentTypeOfName(p.video!.path)!,
              sizeBytes: p.video!.sizeBytes,
            ),
          ],
        ),
        DraftFormat.cardNews => PieceManifest(
          pieceIndex: p.pieceIndex,
          files: _photoManifests(p),
        ),
        DraftFormat.blog => PieceManifest(
          pieceIndex: p.pieceIndex,
          bodyText: p.body,
          files: _photoManifests(p),
        ),
      },
  ];

  static List<FileManifest> _photoManifests(PieceDraft p) => [
    for (final photo in p.photos)
      FileManifest(
        contentType: photoContentTypeOfName(photo.path)!,
        sizeBytes: photo.sizeBytes,
      ),
  ];

  /// 편 번호와 파일 순서(서버가 경로 `…/p{편}/{순서}-….`에 넣는다)로 서버가 준 파일 id를 기기 경로에 잇는다. 경로를
  /// 읽지 못하면 서버가 준 순서(편 번호, 파일 순서)를 따른다.
  Map<String, String> _mapFiles(
    List<UploadTarget> targets,
    DraftUploadState s,
  ) {
    final ordered = <({int piece, int ordinal, String path, int size})>[];
    for (final p in s.pieces) {
      if (s.overview.format == DraftFormat.video) {
        ordered.add((
          piece: p.pieceIndex,
          ordinal: 1,
          path: p.video!.path,
          size: p.video!.sizeBytes,
        ));
      } else {
        for (var i = 0; i < p.photos.length; i++) {
          ordered.add((
            piece: p.pieceIndex,
            ordinal: i + 1,
            path: p.photos[i].path,
            size: p.photos[i].sizeBytes,
          ));
        }
      }
    }
    final result = <String, String>{};
    for (var i = 0; i < targets.length; i++) {
      final t = targets[i];
      final m = RegExp(r'/p(\d+)/(\d+)-').firstMatch(t.path);
      final byPath = m == null
          ? null
          : ordered
                .where(
                  (o) =>
                      o.piece == int.parse(m.group(1)!) &&
                      o.ordinal == int.parse(m.group(2)!),
                )
                .firstOrNull;
      final match = byPath ?? (i < ordered.length ? ordered[i] : null);
      if (match != null) result[t.fileId] = match.path;
    }
    return result;
  }

  /// `초안 v{n} 올리기`. 판본을 만들고 파일을 올린 뒤 제출한다.
  Future<void> start() async {
    final s = state.value;
    if (s == null || !s.canStart) return;
    state = AsyncData(s.copyWith(busy: true, clearNotice: true));
    final DraftUpload upload;
    try {
      upload = await _repo.createVersion(collaborationId, _manifestOf(s));
    } catch (error) {
      if (!ref.mounted) return;
      state = AsyncData(s.copyWith(busy: false, notice: _messageOf(error)));
      return;
    }
    if (!ref.mounted) return;
    _files = _mapFiles(upload.targets, s);
    _done = {};
    await _sessions.write(
      upload.draftId,
      DraftUploadSession(version: upload.version, files: _files),
    );
    final total = <String, int>{
      for (final t in upload.targets)
        if (_files[t.fileId] != null) t.fileId: _sizeOf(s, _files[t.fileId]!),
    };
    state = AsyncData(
      s.copyWith(
        busy: false,
        phase: UploadPhase.uploading,
        draftId: upload.draftId,
        version: upload.version,
        sent: {for (final id in total.keys) id: 0},
        total: total,
      ),
    );
    await _uploadAll(upload);
  }

  static int _sizeOf(DraftUploadState s, String path) {
    for (final p in s.pieces) {
      if (p.video?.path == path) return p.video!.sizeBytes;
      for (final photo in p.photos) {
        if (photo.path == path) return photo.sizeBytes;
      }
    }
    return 0;
  }

  /// 앱을 껐다 켰다: 기기에 남은 파일 위치로 올리다 만 판본을 이어 올린다. 토큰은 새로 받는다.
  Future<void> _resumeStored(
    DraftUploading stored,
    DraftUploadSession session,
  ) async {
    final s = state.value;
    if (_disposed || s == null || s.started) return;
    _files = session.files;
    _done = {...session.done};
    final total = <String, int>{};
    try {
      for (final e in session.files.entries) {
        total[e.key] = await File(e.value).length();
      }
    } on FileSystemException {
      // 있는지 본 뒤에 파일이 사라졌다. 이어 올릴 수 없으니 세션을 버리고 새로 올리게 둔다.
      await _sessions.clear(stored.draftId);
      return;
    }
    if (!ref.mounted) return;
    state = AsyncData(
      s.copyWith(
        phase: UploadPhase.uploading,
        draftId: stored.draftId,
        version: stored.version,
        // 이미 끝난 파일은 보낸 바이트를 전체로 잡아 진행률이 실제보다 낮게 보이지 않는다.
        sent: {
          for (final id in total.keys) id: _done.contains(id) ? total[id]! : 0,
        },
        total: total,
      ),
    );
    await _reissueAndUpload(stored.draftId, stored.version);
  }

  /// `이어 올리기`. 멈췄거나 실패한 올리기를 새 토큰으로 이어 간다(받은 위치는 저장소가 기억한다).
  Future<void> resume() async {
    final s = state.value;
    final id = s?.draftId;
    if (s == null || id == null) return;
    if (s.phase != UploadPhase.paused && s.phase != UploadPhase.failed) return;
    state = AsyncData(
      s.copyWith(phase: UploadPhase.uploading, clearNotice: true),
    );
    await _reissueAndUpload(id, s.version ?? 0);
  }

  Future<void> _reissueAndUpload(String draftId, int version) async {
    final DraftUpload upload;
    try {
      upload = await _repo.reissueTokens(draftId);
    } catch (error) {
      if (!ref.mounted) return;
      _fail(_messageOf(error));
      return;
    }
    if (!ref.mounted) return;
    await _uploadAll(upload);
  }

  Future<void> _uploadAll(DraftUpload upload) async {
    final run = ++_run;
    await _markAlreadyUploaded(upload);
    if (!ref.mounted || run != _run) return;
    for (final target in upload.targets) {
      final path = _files[target.fileId];
      if (path == null || _done.contains(target.fileId)) continue;
      var finished = false;
      await for (final p in _uploader.upload(target, path)) {
        if (_disposed || run != _run) return;
        final s = state.value;
        if (s == null) return;
        state = AsyncData(
          s.copyWith(
            sent: {...s.sent, p.fileId: p.sentBytes},
            total: p.totalBytes > 0
                ? {...s.total, p.fileId: p.totalBytes}
                : null,
            phase: switch (p.state) {
              UploadState.paused => UploadPhase.paused,
              UploadState.failed => UploadPhase.failed,
              _ => UploadPhase.uploading,
            },
            notice: p.state == UploadState.failed
                ? DraftTexts.uploadFailed
                : null,
            clearNotice: p.state != UploadState.failed,
          ),
        );
        if (p.state == UploadState.failed) return;
        if (p.state == UploadState.done) finished = true;
      }
      if (_disposed || run != _run) return;
      if (!finished) return;
      _done.add(target.fileId);
      await _sessions.write(
        upload.draftId,
        DraftUploadSession(version: upload.version, files: _files, done: _done),
      );
    }
    await _complete(upload.draftId);
  }

  /// 서버가 이미 다 올라갔다고 알린 파일(토큰 재발급 응답의 `uploadedFileIds`)은 다시 올리지 않는다. 끝난 것으로 적고
  /// 진행률도 전체로 맞춘다. 서버는 이런 파일에 토큰을 주지 않으므로(저장소가 중복으로 거절) 올리려 해도 올릴 수 없다.
  Future<void> _markAlreadyUploaded(DraftUpload upload) async {
    final fresh = [
      for (final id in upload.uploadedFileIds)
        if (_files.containsKey(id) && !_done.contains(id)) id,
    ];
    if (fresh.isEmpty) return;
    _done.addAll(fresh);
    final s = state.value;
    if (s != null) {
      state = AsyncData(
        s.copyWith(
          sent: {
            ...s.sent,
            for (final id in fresh) id: s.total[id] ?? s.sent[id] ?? 0,
          },
        ),
      );
    }
    await _sessions.write(
      upload.draftId,
      DraftUploadSession(version: upload.version, files: _files, done: _done),
    );
  }

  Future<void> _complete(String draftId) async {
    final s = state.value;
    if (s == null) return;
    state = AsyncData(s.copyWith(phase: UploadPhase.completing));
    try {
      final version = await _repo.complete(draftId);
      if (!ref.mounted) return;
      await _sessions.clear(draftId);
      state = AsyncData(
        (state.value ?? s).copyWith(
          phase: UploadPhase.done,
          completedDraftId: version.id,
          version: version.version,
        ),
      );
      ref.invalidate(collaborationViewModelProvider(collaborationId));
      ref.invalidate(collaborationListViewModelProvider);
    } catch (error) {
      if (!ref.mounted) return;
      _fail(_messageOf(error));
    }
  }

  void _fail(String message) {
    final s = state.value;
    if (s == null) return;
    state = AsyncData(s.copyWith(phase: UploadPhase.failed, notice: message));
  }

  /// 떠나기 확인에서 `그만두기`. 올리기를 멈추고 판본을 버린다(서버가 올린 파일도 지운다).
  Future<void> abandon() async {
    final s = state.value;
    final id = s?.draftId;
    _run++;
    for (final fileId in _files.keys) {
      await _uploader.cancel(fileId);
    }
    if (id != null) {
      await _sessions.clear(id);
      try {
        await _repo.abandon(id);
      } catch (_) {
        // 서버가 못 지워도 나가는 데는 지장이 없다. 남은 파일은 정리 작업이 지운다.
      }
    }
  }

  static String _messageOf(Object error) => switch (error) {
    ProductionFailure(:final message)
        when message != null && message.trim().isNotEmpty =>
      message,
    _ => actionFailedMessage,
  };
}
