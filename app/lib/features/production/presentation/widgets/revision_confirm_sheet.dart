// 휴면: 광고주 통합(2026-11-26)으로 닿는 곳이 없다. '초안 검토 받기' 계획이 다시 연결한다. 화면·저장소는 태그 before-advertiser-merge에 있다.

import 'package:flutter/material.dart';

import '../production_text.dart';
import 'draft_confirm_sheet.dart';

/// 브랜드의 `방향 수정 요청`을 누르면 올라오는 확인 시트(캔버스 밖). `요청하기`면 true, `취소`나 바깥을 누르면
/// null을 돌려준다. 시트는 자기만 닫고, 요청을 보내는 일은 부른 쪽이 한다.
/// 글 몇 줄과 버튼 둘뿐이라 다른 짧은 확인(취소·거절 시트)처럼 내용만큼만 올라오는 작은 시트를 쓴다.
Future<bool?> showRevisionConfirmSheet(BuildContext context) =>
    showDraftConfirmSheet(
      context,
      message: GuideTexts.revisionConfirm,
      yes: GuideTexts.revisionConfirmYes,
      no: GuideTexts.revisionConfirmNo,
    );
