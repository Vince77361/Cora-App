import 'package:cora/features/collaboration/domain/collaboration.dart';
import 'package:cora/features/production/domain/draft_comment.dart';
import 'package:cora/features/production/domain/draft_overview.dart';
import 'package:cora/features/production/domain/draft_uploader.dart';
import 'package:cora/features/production/domain/draft_version.dart';

const draftCollabId = 'b0b0b0b0-aaaa-bbbb-cccc-000000000014';

/// 캔버스 14의 견본 댓글 셋: 0:03·0:08은 브랜드, 0:18은 나(크리에이터 기준).
List<DraftComment> sampleComments({bool viewerIsBrand = false}) => [
  DraftComment(
    id: 'c1',
    authorName: '모아 스튜디오',
    authorRole: CollaborationRole.commissioner,
    createdAt: DateTime.utc(2026, 11, 22, 1),
    mine: viewerIsBrand,
    anchor: const Anchor.second(1, 3),
    text: '도입부 손 클로즈업이 좋아요. 그대로 가주세요.',
  ),
  DraftComment(
    id: 'c2',
    authorName: '모아 스튜디오',
    authorRole: CollaborationRole.commissioner,
    createdAt: DateTime.utc(2026, 11, 22, 2),
    mine: viewerIsBrand,
    anchor: const Anchor.second(1, 8),
    text: '제품 소재를 설명하는 자막을 한 줄 넣을 수 있을까요?',
  ),
  DraftComment(
    id: 'c3',
    authorName: '나',
    authorRole: CollaborationRole.creator,
    createdAt: DateTime.utc(2026, 11, 22, 3),
    mine: !viewerIsBrand,
    anchor: const Anchor.second(1, 18),
    text: '여기서 제품명을 말로 한 번 더 언급할게요.',
  ),
];

DraftPiece videoPiece({
  int index = 1,
  String code = 'A12',
  String? url = 'https://files.test/v2.mp4',
  int duration = 30,
}) => DraftPiece(
  pieceIndex: index,
  kind: DraftPieceKind.video,
  fileCode: code,
  videoUrl: url,
  durationSec: duration,
  images: const [],
  bodyText: null,
);

DraftPiece imagesPiece({
  int index = 1,
  String code = 'B07',
  int count = 3,
  bool purged = false,
}) => DraftPiece(
  pieceIndex: index,
  kind: DraftPieceKind.images,
  fileCode: code,
  videoUrl: null,
  durationSec: 0,
  images: [
    for (var i = 1; i <= count; i++)
      purged ? null : 'https://files.test/card$i.jpg',
  ],
  bodyText: null,
);

DraftPiece blogPiece({int index = 1, String code = 'C03', int photos = 2}) =>
    DraftPiece(
      pieceIndex: index,
      kind: DraftPieceKind.blog,
      fileCode: code,
      videoUrl: null,
      durationSec: 0,
      images: [for (var i = 1; i <= photos; i++) 'https://files.test/b$i.jpg'],
      bodyText: '손목 위에서 하루를 시작하는 방법을 소개해요.\n두 번째 문단이에요.',
    );

DraftVersion draftVersion({
  String id = 'draft-2',
  String collaborationId = draftCollabId,
  int version = 2,
  bool isLatest = true,
  bool filesPurged = false,
  DateTime? urlsExpireAt,
  List<DraftPiece>? pieces,
  List<DraftComment>? comments,
  bool creatorAd = false,
  bool brandAd = false,
  DateTime? approvedAt,
  List<String> approvedCodes = const [],
  bool? canComment,
  bool? canConfirmAd,
  bool canApprove = false,
}) => DraftVersion(
  id: id,
  collaborationId: collaborationId,
  version: version,
  submittedAt: DateTime.utc(2026, 11, 22, 4),
  isLatest: isLatest,
  filesPurged: filesPurged,
  urlsExpireAt:
      urlsExpireAt ?? (filesPurged ? null : DateTime.utc(2026, 11, 23, 1)),
  pieces: pieces ?? [videoPiece()],
  comments: comments ?? sampleComments(),
  approval: DraftApproval(
    creatorAdConfirmed: creatorAd,
    brandAdConfirmed: brandAd,
    approvedAt: approvedAt,
    approvedFileCodes: approvedCodes,
  ),
  canComment: canComment ?? (isLatest && approvedAt == null),
  canConfirmAd: canConfirmAd ?? (isLatest && approvedAt == null),
  canApprove: canApprove,
);

DraftOverview draftOverview({
  DraftFormat format = DraftFormat.video,
  int pieces = 1,
  int maxVersions = 2,
  List<DraftVersionSummary>? versions,
  bool exhausted = false,
  bool canUpload = true,
  bool canAllowExtra = false,
  DraftUploading? uploading,
}) {
  final list =
      versions ??
      [
        DraftVersionSummary(
          id: 'draft-1',
          version: 1,
          submittedAt: DateTime.utc(2026, 11, 21, 4),
          approvedAt: null,
          fileCodes: const ['A07'],
        ),
        DraftVersionSummary(
          id: 'draft-2',
          version: 2,
          submittedAt: DateTime.utc(2026, 11, 22, 4),
          approvedAt: null,
          fileCodes: const ['A12'],
        ),
      ];
  return DraftOverview(
    format: format,
    pieces: pieces,
    maxVersions: maxVersions,
    usedVersions: list.length,
    exhausted: exhausted,
    canUpload: canUpload,
    canAllowExtra: canAllowExtra,
    uploading: uploading,
    versions: list,
  );
}

DraftOverview emptyOverview({
  DraftFormat format = DraftFormat.video,
  int pieces = 1,
}) => draftOverview(format: format, pieces: pieces, versions: const []);

DraftUpload sampleUpload({
  String draftId = 'draft-up',
  int version = 1,
  List<String> paths = const ['col/v1/p1/1-aaa.mp4'],
}) => DraftUpload(
  draftId: draftId,
  version: version,
  targets: [
    for (var i = 0; i < paths.length; i++)
      UploadTarget(
        draftId: draftId,
        fileId: 'file-${i + 1}',
        path: paths[i],
        endpoint:
            'https://proj.test/storage/v1/upload/resumable/sign/drafts/${paths[i]}',
        token: 'token-${i + 1}',
        expiresAt: DateTime.utc(2026, 11, 23, 2),
        contentType: paths[i].endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
      ),
  ],
);
