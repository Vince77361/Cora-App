import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

import '../../../core/navigation/app_routes.dart';
import '../../offers/presentation/pages/send_offer_page.dart';
import '../domain/creator_public_profile.dart';

/// 프로필의 `제안하기`와 크게 보기의 `제안하기`가 함께 쓰는 길: 그 크리에이터를 받는 사람으로 채운 오퍼 작성(A5)을
/// 연다.
void openOfferFor(BuildContext context, CreatorPublicProfile profile) =>
    context.push(
      AppRoutes.storeOfferNew(profile.creatorId),
      extra: SendOfferArgs.forCreator(
        userId: profile.creatorId,
        displayName: profile.displayName,
        contentFocus: profile.contentFocus,
        photoUrl: profile.photoUrl,
      ),
    );
