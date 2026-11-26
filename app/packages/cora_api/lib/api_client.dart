//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of cora_api;

class ApiClient {
  ApiClient({
    this.basePath = 'http://localhost',
    this.authentication,
  });

  final String basePath;
  final Authentication? authentication;

  var _client = Client();
  final _defaultHeaderMap = <String, String>{};

  /// Returns the current HTTP [Client] instance to use in this class.
  ///
  /// The return value is guaranteed to never be null.
  Client get client => _client;

  /// Requests to use a new HTTP [Client] in this class.
  set client(Client newClient) {
    _client = newClient;
  }

  Map<String, String> get defaultHeaderMap => _defaultHeaderMap;

  void addDefaultHeader(String key, String value) {
    _defaultHeaderMap[key] = value;
  }

  // We don't use a Map<String, String> for queryParams.
  // If collectionFormat is 'multi', a key might appear multiple times.
  Future<Response> invokeAPI(
    String path,
    String method,
    List<QueryParam> queryParams,
    Object? body,
    Map<String, String> headerParams,
    Map<String, String> formParams,
    String? contentType, {
    Future<void>? abortTrigger,
  }) async {
    await authentication?.applyToParams(queryParams, headerParams);

    headerParams.addAll(_defaultHeaderMap);
    if (contentType != null) {
      headerParams['Content-Type'] = contentType;
    }

    final urlEncodedQueryParams = queryParams.map((param) => '$param');
    final queryString = urlEncodedQueryParams.isNotEmpty
        ? '?${urlEncodedQueryParams.join('&')}'
        : '';
    final uri = Uri.parse('$basePath$path$queryString');

    try {
      // Special case for uploading a single file which isn't a 'multipart/form-data'.
      if (body is MultipartFile &&
          (contentType == null ||
              !contentType.toLowerCase().startsWith('multipart/form-data'))) {
        final request =
            AbortableStreamedRequest(method, uri, abortTrigger: abortTrigger);
        request.headers.addAll(headerParams);
        request.contentLength = body.length;
        body.finalize().listen(
              request.sink.add,
              onDone: request.sink.close,
              // ignore: avoid_types_on_closure_parameters
              onError: (Object error, StackTrace trace) => request.sink.close(),
              cancelOnError: true,
            );
        final response = await _client.send(request);
        return Response.fromStream(response);
      }

      if (body is MultipartRequest) {
        final request =
            AbortableMultipartRequest(method, uri, abortTrigger: abortTrigger);
        request.fields.addAll(body.fields);
        request.files.addAll(body.files);
        request.headers.addAll(body.headers);
        request.headers.addAll(headerParams);
        final response = await _client.send(request);
        return Response.fromStream(response);
      }

      final msgBody = contentType == 'application/x-www-form-urlencoded'
          ? formParams
          : await serializeAsync(body);
      final nullableHeaderParams = headerParams.isEmpty ? null : headerParams;

      final request = AbortableRequest(method, uri, abortTrigger: abortTrigger);
      if (nullableHeaderParams != null) {
        request.headers.addAll(nullableHeaderParams);
      }
      if (msgBody is String && msgBody.isNotEmpty) {
        request.body = msgBody;
      } else if (msgBody is List<int> && msgBody.isNotEmpty) {
        request.bodyBytes = msgBody;
      } else if (msgBody is Map<String, String>) {
        request.bodyFields = msgBody;
      }
      final response = await _client.send(request);
      return Response.fromStream(response);
    } on SocketException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'Socket operation failed: $method $path',
        error,
        trace,
      );
    } on TlsException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'TLS/SSL communication failed: $method $path',
        error,
        trace,
      );
    } on IOException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'I/O operation failed: $method $path',
        error,
        trace,
      );
    } on ClientException catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'HTTP connection failed: $method $path',
        error,
        trace,
      );
    } on Exception catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.badRequest,
        'Exception occurred: $method $path',
        error,
        trace,
      );
    }
  }

  Future<dynamic> deserializeAsync(
    String value,
    String targetType, {
    bool growable = false,
  }) async =>
      // ignore: deprecated_member_use_from_same_package
      deserialize(value, targetType, growable: growable);

  @Deprecated(
      'Scheduled for removal in OpenAPI Generator 6.x. Use deserializeAsync() instead.')
  dynamic deserialize(
    String value,
    String targetType, {
    bool growable = false,
  }) {
    // Remove all spaces. Necessary for regular expressions as well.
    targetType =
        targetType.replaceAll(' ', ''); // ignore: parameter_assignments

    // If the expected target type is String, nothing to do...
    return targetType == 'String'
        ? value
        : fromJson(json.decode(value), targetType, growable: growable);
  }

  // ignore: deprecated_member_use_from_same_package
  Future<String> serializeAsync(Object? value) async => serialize(value);

  @Deprecated(
      'Scheduled for removal in OpenAPI Generator 6.x. Use serializeAsync() instead.')
  String serialize(Object? value) => value == null ? '' : json.encode(value);

  /// Returns a native instance of an OpenAPI class matching the [specified type][targetType].
  static dynamic fromJson(
    dynamic value,
    String targetType, {
    bool growable = false,
  }) {
    try {
      switch (targetType) {
        case 'String':
          return value is String ? value : value.toString();
        case 'int':
          return value is int ? value : int.parse('$value');
        case 'double':
          return value is double ? value : double.parse('$value');
        case 'bool':
          if (value is bool) {
            return value;
          }
          final valueString = '$value'.toLowerCase();
          return valueString == 'true' || valueString == '1';
        case 'DateTime':
          return value is DateTime ? value : DateTime.tryParse(value);
        case 'AcceptOfferDto':
          return AcceptOfferDto.fromJson(value);
        case 'AdvanceOnboardingDto':
          return AdvanceOnboardingDto.fromJson(value);
        case 'AdvanceOnboardingStep':
          return AdvanceOnboardingStepTypeTransformer().decode(value);
        case 'AnalyzeLinksDto':
          return AnalyzeLinksDto.fromJson(value);
        case 'AnalyzeStoreLinksResultModel':
          return AnalyzeStoreLinksResultModel.fromJson(value);
        case 'AppConfigModel':
          return AppConfigModel.fromJson(value);
        case 'ApplicantModel':
          return ApplicantModel.fromJson(value);
        case 'ApplicationModel':
          return ApplicationModel.fromJson(value);
        case 'ApplicationStatus':
          return ApplicationStatusTypeTransformer().decode(value);
        case 'ApplyDto':
          return ApplyDto.fromJson(value);
        case 'ApproveDraftDto':
          return ApproveDraftDto.fromJson(value);
        case 'BankModel':
          return BankModel.fromJson(value);
        case 'BlogPhotoImportFailureModel':
          return BlogPhotoImportFailureModel.fromJson(value);
        case 'BlogPhotoImportModel':
          return BlogPhotoImportModel.fromJson(value);
        case 'BlogPhotoPickDto':
          return BlogPhotoPickDto.fromJson(value);
        case 'BlogPostCandidateModel':
          return BlogPostCandidateModel.fromJson(value);
        case 'BlogVerificationModel':
          return BlogVerificationModel.fromJson(value);
        case 'BrandConsentDto':
          return BrandConsentDto.fromJson(value);
        case 'BrandProfileModel':
          return BrandProfileModel.fromJson(value);
        case 'BrandProgressModel':
          return BrandProgressModel.fromJson(value);
        case 'BrandProgressNote':
          return BrandProgressNoteTypeTransformer().decode(value);
        case 'BrandProposalDto':
          return BrandProposalDto.fromJson(value);
        case 'BrandUsageRights':
          return BrandUsageRightsTypeTransformer().decode(value);
        case 'CampaignBudgetLeftModel':
          return CampaignBudgetLeftModel.fromJson(value);
        case 'CampaignDetailModel':
          return CampaignDetailModel.fromJson(value);
        case 'CampaignListCardKind':
          return CampaignListCardKindTypeTransformer().decode(value);
        case 'CampaignListCardModel':
          return CampaignListCardModel.fromJson(value);
        case 'CampaignModel':
          return CampaignModel.fromJson(value);
        case 'CampaignRecommendationsModel':
          return CampaignRecommendationsModel.fromJson(value);
        case 'CampaignStatus':
          return CampaignStatusTypeTransformer().decode(value);
        case 'CampaignTermsModel':
          return CampaignTermsModel.fromJson(value);
        case 'CancelRequestModel':
          return CancelRequestModel.fromJson(value);
        case 'CollaborationCampaignModel':
          return CollaborationCampaignModel.fromJson(value);
        case 'CollaborationCounterpartModel':
          return CollaborationCounterpartModel.fromJson(value);
        case 'CollaborationDeliveryModel':
          return CollaborationDeliveryModel.fromJson(value);
        case 'CollaborationKind':
          return CollaborationKindTypeTransformer().decode(value);
        case 'CollaborationModel':
          return CollaborationModel.fromJson(value);
        case 'CollaborationNextAction':
          return CollaborationNextActionTypeTransformer().decode(value);
        case 'CollaborationRole':
          return CollaborationRoleTypeTransformer().decode(value);
        case 'CollaborationScope':
          return CollaborationScopeTypeTransformer().decode(value);
        case 'CollaborationSettlementModel':
          return CollaborationSettlementModel.fromJson(value);
        case 'CollaborationStage':
          return CollaborationStageTypeTransformer().decode(value);
        case 'CollaborationStepKey':
          return CollaborationStepKeyTypeTransformer().decode(value);
        case 'CollaborationStepModel':
          return CollaborationStepModel.fromJson(value);
        case 'CollaborationStepState':
          return CollaborationStepStateTypeTransformer().decode(value);
        case 'CollaborationStoreModel':
          return CollaborationStoreModel.fromJson(value);
        case 'CollaborationTermsModel':
          return CollaborationTermsModel.fromJson(value);
        case 'CollaborationViewReportStatus':
          return CollaborationViewReportStatusTypeTransformer().decode(value);
        case 'CommentPositionKind':
          return CommentPositionKindTypeTransformer().decode(value);
        case 'CompareField':
          return CompareFieldTypeTransformer().decode(value);
        case 'CompareModel':
          return CompareModel.fromJson(value);
        case 'CompareSideModel':
          return CompareSideModel.fromJson(value);
        case 'CompleteInstagramConnectDto':
          return CompleteInstagramConnectDto.fromJson(value);
        case 'ContentCountModel':
          return ContentCountModel.fromJson(value);
        case 'ContentDraftKind':
          return ContentDraftKindTypeTransformer().decode(value);
        case 'ContentDraftModel':
          return ContentDraftModel.fromJson(value);
        case 'ContentFormat':
          return ContentFormatTypeTransformer().decode(value);
        case 'ContractModel':
          return ContractModel.fromJson(value);
        case 'ContractProgress':
          return ContractProgressTypeTransformer().decode(value);
        case 'ContractStatus':
          return ContractStatusTypeTransformer().decode(value);
        case 'ConversationCounterpartModel':
          return ConversationCounterpartModel.fromJson(value);
        case 'ConversationDetailModel':
          return ConversationDetailModel.fromJson(value);
        case 'ConversationLastMessageModel':
          return ConversationLastMessageModel.fromJson(value);
        case 'ConversationOfferHeadModel':
          return ConversationOfferHeadModel.fromJson(value);
        case 'ConversationSection':
          return ConversationSectionTypeTransformer().decode(value);
        case 'ConversationStatus':
          return ConversationStatusTypeTransformer().decode(value);
        case 'ConversationSummaryModel':
          return ConversationSummaryModel.fromJson(value);
        case 'CoraSideModel':
          return CoraSideModel.fromJson(value);
        case 'CreateCampaignDto':
          return CreateCampaignDto.fromJson(value);
        case 'CreateCreatorSeriesDto':
          return CreateCreatorSeriesDto.fromJson(value);
        case 'CreateDraftCommentDto':
          return CreateDraftCommentDto.fromJson(value);
        case 'CreateDraftVersionDto':
          return CreateDraftVersionDto.fromJson(value);
        case 'CreateFromNaverDto':
          return CreateFromNaverDto.fromJson(value);
        case 'CreatePaymentDto':
          return CreatePaymentDto.fromJson(value);
        case 'CreatePhotoUploadDto':
          return CreatePhotoUploadDto.fromJson(value);
        case 'CreateReportDto':
          return CreateReportDto.fromJson(value);
        case 'CreatorCardDetailModel':
          return CreatorCardDetailModel.fromJson(value);
        case 'CreatorCardModel':
          return CreatorCardModel.fromJson(value);
        case 'CreatorConsentDto':
          return CreatorConsentDto.fromJson(value);
        case 'CreatorProfileModel':
          return CreatorProfileModel.fromJson(value);
        case 'CreatorPublicProfileModel':
          return CreatorPublicProfileModel.fromJson(value);
        case 'CreatorRecommendationsModel':
          return CreatorRecommendationsModel.fromJson(value);
        case 'CreatorSeriesModel':
          return CreatorSeriesModel.fromJson(value);
        case 'CreatorSummaryModel':
          return CreatorSummaryModel.fromJson(value);
        case 'DecisionResultModel':
          return DecisionResultModel.fromJson(value);
        case 'DecisionTargetKind':
          return DecisionTargetKindTypeTransformer().decode(value);
        case 'DeliveryConfirmedBy':
          return DeliveryConfirmedByTypeTransformer().decode(value);
        case 'DeliveryDisputeReason':
          return DeliveryDisputeReasonTypeTransformer().decode(value);
        case 'DeliveryStatus':
          return DeliveryStatusTypeTransformer().decode(value);
        case 'DisputeDeliveryDto':
          return DisputeDeliveryDto.fromJson(value);
        case 'DisputeViewReportDto':
          return DisputeViewReportDto.fromJson(value);
        case 'DraftApprovalModel':
          return DraftApprovalModel.fromJson(value);
        case 'DraftCommentModel':
          return DraftCommentModel.fromJson(value);
        case 'DraftFileManifestDto':
          return DraftFileManifestDto.fromJson(value);
        case 'DraftOverviewModel':
          return DraftOverviewModel.fromJson(value);
        case 'DraftPieceKind':
          return DraftPieceKindTypeTransformer().decode(value);
        case 'DraftPieceManifestDto':
          return DraftPieceManifestDto.fromJson(value);
        case 'DraftPieceModel':
          return DraftPieceModel.fromJson(value);
        case 'DraftSceneModel':
          return DraftSceneModel.fromJson(value);
        case 'DraftUploadModel':
          return DraftUploadModel.fromJson(value);
        case 'DraftUploadTargetModel':
          return DraftUploadTargetModel.fromJson(value);
        case 'DraftUploadingModel':
          return DraftUploadingModel.fromJson(value);
        case 'DraftVersionModel':
          return DraftVersionModel.fromJson(value);
        case 'DraftVersionSummaryModel':
          return DraftVersionSummaryModel.fromJson(value);
        case 'DraftVideoModel':
          return DraftVideoModel.fromJson(value);
        case 'DropCollaborationDto':
          return DropCollaborationDto.fromJson(value);
        case 'DropReasonChoice':
          return DropReasonChoiceTypeTransformer().decode(value);
        case 'EndOfferDto':
          return EndOfferDto.fromJson(value);
        case 'EndedOfferModel':
          return EndedOfferModel.fromJson(value);
        case 'FeaturedPostDraftModel':
          return FeaturedPostDraftModel.fromJson(value);
        case 'FeaturedPostInputDto':
          return FeaturedPostInputDto.fromJson(value);
        case 'FeaturedPostKind':
          return FeaturedPostKindTypeTransformer().decode(value);
        case 'FeaturedPostModel':
          return FeaturedPostModel.fromJson(value);
        case 'FeaturedPostSource':
          return FeaturedPostSourceTypeTransformer().decode(value);
        case 'FeeBand':
          return FeeBandTypeTransformer().decode(value);
        case 'FeeRatesModel':
          return FeeRatesModel.fromJson(value);
        case 'FixedCashMaxModel':
          return FixedCashMaxModel.fromJson(value);
        case 'FixedCashRangeModel':
          return FixedCashRangeModel.fromJson(value);
        case 'GuideScenesDto':
          return GuideScenesDto.fromJson(value);
        case 'HealthModel':
          return HealthModel.fromJson(value);
        case 'ImportBlogPhotosDto':
          return ImportBlogPhotosDto.fromJson(value);
        case 'ImportInstagramPostsDto':
          return ImportInstagramPostsDto.fromJson(value);
        case 'IndustryCategory':
          return IndustryCategoryTypeTransformer().decode(value);
        case 'InquiryDto':
          return InquiryDto.fromJson(value);
        case 'InquiryResultModel':
          return InquiryResultModel.fromJson(value);
        case 'InstagramConnectUrlModel':
          return InstagramConnectUrlModel.fromJson(value);
        case 'InstagramConnectionModel':
          return InstagramConnectionModel.fromJson(value);
        case 'InstagramPostModel':
          return InstagramPostModel.fromJson(value);
        case 'InterestCardModel':
          return InterestCardModel.fromJson(value);
        case 'InterestState':
          return InterestStateTypeTransformer().decode(value);
        case 'InterestTab':
          return InterestTabTypeTransformer().decode(value);
        case 'KeepCounterpartKind':
          return KeepCounterpartKindTypeTransformer().decode(value);
        case 'KeepCounterpartModel':
          return KeepCounterpartModel.fromJson(value);
        case 'KeepDropReason':
          return KeepDropReasonTypeTransformer().decode(value);
        case 'KeepEntriesTab':
          return KeepEntriesTabTypeTransformer().decode(value);
        case 'KeepEntryModel':
          return KeepEntryModel.fromJson(value);
        case 'KeepKind':
          return KeepKindTypeTransformer().decode(value);
        case 'KeepNextActionKind':
          return KeepNextActionKindTypeTransformer().decode(value);
        case 'KeepNextActionModel':
          return KeepNextActionModel.fromJson(value);
        case 'ManualBranchDto':
          return ManualBranchDto.fromJson(value);
        case 'ManualStoreDto':
          return ManualStoreDto.fromJson(value);
        case 'MarkReadDto':
          return MarkReadDto.fromJson(value);
        case 'MarkSeenDto':
          return MarkSeenDto.fromJson(value);
        case 'MatchReason':
          return MatchReasonTypeTransformer().decode(value);
        case 'MeModel':
          return MeModel.fromJson(value);
        case 'MessageCardModel':
          return MessageCardModel.fromJson(value);
        case 'MessageKind':
          return MessageKindTypeTransformer().decode(value);
        case 'MessageModel':
          return MessageModel.fromJson(value);
        case 'MutedModel':
          return MutedModel.fromJson(value);
        case 'MyApplicationStatus':
          return MyApplicationStatusTypeTransformer().decode(value);
        case 'MyFeaturedPostModel':
          return MyFeaturedPostModel.fromJson(value);
        case 'MyOpenOfferModel':
          return MyOpenOfferModel.fromJson(value);
        case 'MyStoreModel':
          return MyStoreModel.fromJson(value);
        case 'NaverPlaceCandidateModel':
          return NaverPlaceCandidateModel.fromJson(value);
        case 'NewProposalRecipientKind':
          return NewProposalRecipientKindTypeTransformer().decode(value);
        case 'NewProposalScreen':
          return NewProposalScreenTypeTransformer().decode(value);
        case 'NewProposalTargetModel':
          return NewProposalTargetModel.fromJson(value);
        case 'NotRequired':
          return NotRequiredTypeTransformer().decode(value);
        case 'NoticesModel':
          return NoticesModel.fromJson(value);
        case 'NotificationActorModel':
          return NotificationActorModel.fromJson(value);
        case 'NotificationGlyph':
          return NotificationGlyphTypeTransformer().decode(value);
        case 'NotificationModel':
          return NotificationModel.fromJson(value);
        case 'NotificationPageModel':
          return NotificationPageModel.fromJson(value);
        case 'NotificationSettingsModel':
          return NotificationSettingsModel.fromJson(value);
        case 'NotificationTab':
          return NotificationTabTypeTransformer().decode(value);
        case 'NotificationTabFilter':
          return NotificationTabFilterTypeTransformer().decode(value);
        case 'NotificationTargetModel':
          return NotificationTargetModel.fromJson(value);
        case 'OfferConversationModel':
          return OfferConversationModel.fromJson(value);
        case 'OfferEndReason':
          return OfferEndReasonTypeTransformer().decode(value);
        case 'OfferEndStatus':
          return OfferEndStatusTypeTransformer().decode(value);
        case 'OfferParty':
          return OfferPartyTypeTransformer().decode(value);
        case 'OfferTermsModel':
          return OfferTermsModel.fromJson(value);
        case 'OfferVersionModel':
          return OfferVersionModel.fromJson(value);
        case 'OfferVersionSeriesModel':
          return OfferVersionSeriesModel.fromJson(value);
        case 'OfferView':
          return OfferViewTypeTransformer().decode(value);
        case 'PassReason':
          return PassReasonTypeTransformer().decode(value);
        case 'PassReasonDto':
          return PassReasonDto.fromJson(value);
        case 'PaymentCreatedModel':
          return PaymentCreatedModel.fromJson(value);
        case 'PaymentMethod':
          return PaymentMethodTypeTransformer().decode(value);
        case 'PaymentQuoteModel':
          return PaymentQuoteModel.fromJson(value);
        case 'PaymentStatus':
          return PaymentStatusTypeTransformer().decode(value);
        case 'PaymentStatusModel':
          return PaymentStatusModel.fromJson(value);
        case 'PayoutAccountModel':
          return PayoutAccountModel.fromJson(value);
        case 'PayoutStatus':
          return PayoutStatusTypeTransformer().decode(value);
        case 'PerViewInputDto':
          return PerViewInputDto.fromJson(value);
        case 'PhotoUploadModel':
          return PhotoUploadModel.fromJson(value);
        case 'PreviewCardModel':
          return PreviewCardModel.fromJson(value);
        case 'PreviewCardsModel':
          return PreviewCardsModel.fromJson(value);
        case 'PrinciplesModel':
          return PrinciplesModel.fromJson(value);
        case 'ProductTrialDays':
          return ProductTrialDaysTypeTransformer().decode(value);
        case 'ProductionGuideModel':
          return ProductionGuideModel.fromJson(value);
        case 'ProposalCounterpartModel':
          return ProposalCounterpartModel.fromJson(value);
        case 'ProposalDetailModel':
          return ProposalDetailModel.fromJson(value);
        case 'ProposalEndKind':
          return ProposalEndKindTypeTransformer().decode(value);
        case 'ProposalGroup':
          return ProposalGroupTypeTransformer().decode(value);
        case 'ProposalInboxRowModel':
          return ProposalInboxRowModel.fromJson(value);
        case 'ProposalModel':
          return ProposalModel.fromJson(value);
        case 'ProposalPerformanceDto':
          return ProposalPerformanceDto.fromJson(value);
        case 'ProposalPerformanceModel':
          return ProposalPerformanceModel.fromJson(value);
        case 'ProposalPersonModel':
          return ProposalPersonModel.fromJson(value);
        case 'ProposalRowModel':
          return ProposalRowModel.fromJson(value);
        case 'ProposalStoreModel':
          return ProposalStoreModel.fromJson(value);
        case 'ProposalTab':
          return ProposalTabTypeTransformer().decode(value);
        case 'ProposeRewardDto':
          return ProposeRewardDto.fromJson(value);
        case 'ProposeVersionDto':
          return ProposeVersionDto.fromJson(value);
        case 'PutDecisionDto':
          return PutDecisionDto.fromJson(value);
        case 'QuietHours':
          return QuietHoursTypeTransformer().decode(value);
        case 'ReceivedOfferModel':
          return ReceivedOfferModel.fromJson(value);
        case 'ReceivedOfferTab':
          return ReceivedOfferTabTypeTransformer().decode(value);
        case 'RecommendedApplicantModel':
          return RecommendedApplicantModel.fromJson(value);
        case 'RecommendedApplicantsModel':
          return RecommendedApplicantsModel.fromJson(value);
        case 'RecommendedSource':
          return RecommendedSourceTypeTransformer().decode(value);
        case 'ReconnectGreetingModel':
          return ReconnectGreetingModel.fromJson(value);
        case 'ReplaceFeaturedPostsDto':
          return ReplaceFeaturedPostsDto.fromJson(value);
        case 'ReportCreatedModel':
          return ReportCreatedModel.fromJson(value);
        case 'ReportReason':
          return ReportReasonTypeTransformer().decode(value);
        case 'ReportTargetKind':
          return ReportTargetKindTypeTransformer().decode(value);
        case 'RetroChip':
          return RetroChipTypeTransformer().decode(value);
        case 'RetrospectiveModel':
          return RetrospectiveModel.fromJson(value);
        case 'RevisionScope':
          return RevisionScopeTypeTransformer().decode(value);
        case 'RewardConfigModel':
          return RewardConfigModel.fromJson(value);
        case 'RewardInputDto':
          return RewardInputDto.fromJson(value);
        case 'RewardPerformanceDto':
          return RewardPerformanceDto.fromJson(value);
        case 'RewardRangeModel':
          return RewardRangeModel.fromJson(value);
        case 'SaveRetrospectiveDto':
          return SaveRetrospectiveDto.fromJson(value);
        case 'SavedDecision':
          return SavedDecisionTypeTransformer().decode(value);
        case 'SendMessageDto':
          return SendMessageDto.fromJson(value);
        case 'SendOfferDto':
          return SendOfferDto.fromJson(value);
        case 'SendableMessageKind':
          return SendableMessageKindTypeTransformer().decode(value);
        case 'SentOfferModel':
          return SentOfferModel.fromJson(value);
        case 'SetAdDisclosureDto':
          return SetAdDisclosureDto.fromJson(value);
        case 'SetDefaultTermsDto':
          return SetDefaultTermsDto.fromJson(value);
        case 'SetMutedDto':
          return SetMutedDto.fromJson(value);
        case 'SettlementMethod':
          return SettlementMethodTypeTransformer().decode(value);
        case 'SourceLinkInputDto':
          return SourceLinkInputDto.fromJson(value);
        case 'SourceLinkKind':
          return SourceLinkKindTypeTransformer().decode(value);
        case 'StoreBranchModel':
          return StoreBranchModel.fromJson(value);
        case 'StoreCreatorCardModel':
          return StoreCreatorCardModel.fromJson(value);
        case 'StoreCreatorRecommendationsModel':
          return StoreCreatorRecommendationsModel.fromJson(value);
        case 'StoreDetailModel':
          return StoreDetailModel.fromJson(value);
        case 'StoreHomeSummaryModel':
          return StoreHomeSummaryModel.fromJson(value);
        case 'StoreInterestCardModel':
          return StoreInterestCardModel.fromJson(value);
        case 'StoreInterestTab':
          return StoreInterestTabTypeTransformer().decode(value);
        case 'StoreOnboardingStep':
          return StoreOnboardingStepTypeTransformer().decode(value);
        case 'StoreProposalDto':
          return StoreProposalDto.fromJson(value);
        case 'StoreProposalResultModel':
          return StoreProposalResultModel.fromJson(value);
        case 'StoreResultCreatorModel':
          return StoreResultCreatorModel.fromJson(value);
        case 'StoreResultModel':
          return StoreResultModel.fromJson(value);
        case 'StoreSourceLinkModel':
          return StoreSourceLinkModel.fromJson(value);
        case 'StoreStatus':
          return StoreStatusTypeTransformer().decode(value);
        case 'StoreSummaryModel':
          return StoreSummaryModel.fromJson(value);
        case 'SubmitContentDto':
          return SubmitContentDto.fromJson(value);
        case 'SubmitViewEvidenceDto':
          return SubmitViewEvidenceDto.fromJson(value);
        case 'SwipeDecisionKind':
          return SwipeDecisionKindTypeTransformer().decode(value);
        case 'SwipeTargetKind':
          return SwipeTargetKindTypeTransformer().decode(value);
        case 'TermsAgreement':
          return TermsAgreementTypeTransformer().decode(value);
        case 'TermsField':
          return TermsFieldTypeTransformer().decode(value);
        case 'TermsHistoryModel':
          return TermsHistoryModel.fromJson(value);
        case 'TermsLatestModel':
          return TermsLatestModel.fromJson(value);
        case 'TermsPerformanceModel':
          return TermsPerformanceModel.fromJson(value);
        case 'TermsProposer':
          return TermsProposerTypeTransformer().decode(value);
        case 'TermsVersionModel':
          return TermsVersionModel.fromJson(value);
        case 'TrialBanner':
          return TrialBannerTypeTransformer().decode(value);
        case 'TrialComparisonModel':
          return TrialComparisonModel.fromJson(value);
        case 'TrialInfoDto':
          return TrialInfoDto.fromJson(value);
        case 'TrialInfoModel':
          return TrialInfoModel.fromJson(value);
        case 'TrialSideModel':
          return TrialSideModel.fromJson(value);
        case 'UndoneDecisionModel':
          return UndoneDecisionModel.fromJson(value);
        case 'UnreadCountModel':
          return UnreadCountModel.fromJson(value);
        case 'UpdateCampaignDto':
          return UpdateCampaignDto.fromJson(value);
        case 'UpdateKeepEntryDto':
          return UpdateKeepEntryDto.fromJson(value);
        case 'UpdateNotificationSettingsDto':
          return UpdateNotificationSettingsDto.fromJson(value);
        case 'UpdateRoleDto':
          return UpdateRoleDto.fromJson(value);
        case 'UpdateStoreDto':
          return UpdateStoreDto.fromJson(value);
        case 'UpsertBrandProfileDto':
          return UpsertBrandProfileDto.fromJson(value);
        case 'UpsertCreatorProfileDto':
          return UpsertCreatorProfileDto.fromJson(value);
        case 'UpsertPayoutAccountDto':
          return UpsertPayoutAccountDto.fromJson(value);
        case 'UpsertPrinciplesDto':
          return UpsertPrinciplesDto.fromJson(value);
        case 'UsageRights':
          return UsageRightsTypeTransformer().decode(value);
        case 'UserRole':
          return UserRoleTypeTransformer().decode(value);
        case 'ViewReportCalcModel':
          return ViewReportCalcModel.fromJson(value);
        case 'ViewReportEvidenceModel':
          return ViewReportEvidenceModel.fromJson(value);
        case 'ViewReportModel':
          return ViewReportModel.fromJson(value);
        case 'ViewReportSource':
          return ViewReportSourceTypeTransformer().decode(value);
        case 'ViewReportStatus':
          return ViewReportStatusTypeTransformer().decode(value);
        case 'VoucherDefaultsModel':
          return VoucherDefaultsModel.fromJson(value);
        case 'VoucherInputDto':
          return VoucherInputDto.fromJson(value);
        case 'WalletAccountModel':
          return WalletAccountModel.fromJson(value);
        case 'WalletEntryKind':
          return WalletEntryKindTypeTransformer().decode(value);
        case 'WalletEntryModel':
          return WalletEntryModel.fromJson(value);
        case 'WalletModel':
          return WalletModel.fromJson(value);
        case 'WalletNextPayoutModel':
          return WalletNextPayoutModel.fromJson(value);
        default:
          dynamic match;
          if (value is List &&
              (match = _regList.firstMatch(targetType)?.group(1)) != null) {
            return value
                .map<dynamic>((dynamic v) => fromJson(
                      v,
                      match,
                      growable: growable,
                    ))
                .toList(growable: growable);
          }
          if (value is Set &&
              (match = _regSet.firstMatch(targetType)?.group(1)) != null) {
            return value
                .map<dynamic>((dynamic v) => fromJson(
                      v,
                      match,
                      growable: growable,
                    ))
                .toSet();
          }
          if (value is Map &&
              (match = _regMap.firstMatch(targetType)?.group(1)) != null) {
            return Map<String, dynamic>.fromIterables(
              value.keys.cast<String>(),
              value.values.map<dynamic>((dynamic v) => fromJson(
                    v,
                    match,
                    growable: growable,
                  )),
            );
          }
      }
    } on Exception catch (error, trace) {
      throw ApiException.withInner(
        HttpStatus.internalServerError,
        'Exception during deserialization.',
        error,
        trace,
      );
    }
    throw ApiException(
      HttpStatus.internalServerError,
      'Could not find a suitable class for deserialization',
    );
  }
}

/// Primarily intended for use in an isolate.
class DeserializationMessage {
  const DeserializationMessage({
    required this.json,
    required this.targetType,
    this.growable = false,
  });

  /// The JSON value to deserialize.
  final String json;

  /// Target type to deserialize to.
  final String targetType;

  /// Whether to make deserialized lists or maps growable.
  final bool growable;
}

/// Primarily intended for use in an isolate.
Future<dynamic> decodeAsync(DeserializationMessage message) async {
  // Remove all spaces. Necessary for regular expressions as well.
  final targetType = message.targetType.replaceAll(' ', '');

  // If the expected target type is String, nothing to do...
  return targetType == 'String' ? message.json : json.decode(message.json);
}

/// Primarily intended for use in an isolate.
Future<dynamic> deserializeAsync(DeserializationMessage message) async {
  // Remove all spaces. Necessary for regular expressions as well.
  final targetType = message.targetType.replaceAll(' ', '');

  // If the expected target type is String, nothing to do...
  return targetType == 'String'
      ? message.json
      : ApiClient.fromJson(
          json.decode(message.json),
          targetType,
          growable: message.growable,
        );
}

/// Primarily intended for use in an isolate.
Future<String> serializeAsync(Object? value) async =>
    value == null ? '' : json.encode(value);
