import { ApiProperty } from '@nestjs/swagger';
import { UsageRights } from '@prisma/client';

// 고를 수 있는 값의 범위. 앱은 숫자를 따로 적지 않고 이 값으로 입력 칸을 만든다.
export class RewardRangeModel {
  @ApiProperty({ type: 'integer' })
  min!: number;

  @ApiProperty({ type: 'integer' })
  max!: number;

  @ApiProperty({ type: 'integer' })
  step!: number;

  @ApiProperty({ type: 'integer' })
  default!: number;
}

export class FixedCashMaxModel {
  @ApiProperty({ type: 'integer', description: '가게가 맡길 때의 최대(원).' })
  store!: number;
}

export class FixedCashRangeModel {
  @ApiProperty({ type: FixedCashMaxModel })
  maxByCommissioner!: FixedCashMaxModel;

  @ApiProperty({ type: 'integer' })
  step!: number;

  @ApiProperty({ type: 'integer', isArray: true })
  presets!: number[];
}

export class VoucherDefaultsModel {
  @ApiProperty()
  defaultName!: string;

  @ApiProperty({ type: 'integer' })
  defaultValue!: number;

  @ApiProperty({ type: 'integer' })
  defaultPeople!: number;

  @ApiProperty({ type: 'integer' })
  maxPeople!: number;

  @ApiProperty({ type: 'integer', description: '식사권 금액의 최솟값(원).' })
  minValue!: number;

  @ApiProperty({ type: 'integer', description: '식사권 금액의 최댓값(원).' })
  maxValue!: number;
}

export class RewardConfigModel {
  @ApiProperty({ type: RewardRangeModel, description: '1,000회당 원.' })
  viewRate!: RewardRangeModel;

  @ApiProperty({
    type: RewardRangeModel,
    description: '블로그 글의 클릭 단가. 1클릭당 원.',
  })
  clickRate!: RewardRangeModel;

  @ApiProperty({ type: RewardRangeModel, description: '조회수 수당 상한(원).' })
  perViewCap!: RewardRangeModel;

  @ApiProperty({ type: FixedCashRangeModel })
  fixedCash!: FixedCashRangeModel;

  @ApiProperty({ type: VoucherDefaultsModel })
  voucher!: VoucherDefaultsModel;

  @ApiProperty({ enum: UsageRights, enumName: 'UsageRights' })
  usageRightsDefault!: UsageRights;

  @ApiProperty({
    type: 'integer',
    description: '게시 뒤 조회수를 재는 기간(일).',
  })
  countingDays!: number;
}

export class FeeRatesModel {
  @ApiProperty({ type: 'integer', description: '가게 오퍼 수수료율(%).' })
  storeOffer!: number;

  @ApiProperty({ type: 'integer', description: '입찰 수수료율(%).' })
  bid!: number;
}

// 앱이 여러 화면에 그대로 보여 주는 안내 문구. 빌드 없이 바꾸려고 서버가 내려 준다.
export class NoticesModel {
  @ApiProperty({
    description:
      '협업 면책 한 줄. F2 보내기 전 검토, 제안 상세의 수락 버튼 위, A8 결제 버튼 위에 작은 글씨로 둔다. 비지 않는다.',
  })
  collaborationDisclaimer!: string;
}

// 업데이트 화면의 버튼이 여는 스토어 주소. 스토어에 올리기 전에는 null이고, 앱은 단추 없이 안내만 보인다.
export class StoreUrlsModel {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'App Store 주소(https). 없으면 null.',
  })
  ios!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Google Play 주소(https). 없으면 null.',
  })
  android!: string | null;
}

export class AppConfigModel {
  @ApiProperty({ type: RewardConfigModel })
  reward!: RewardConfigModel;

  @ApiProperty({ type: FeeRatesModel })
  feeRates!: FeeRatesModel;

  @ApiProperty({
    description:
      '납품 확인(링크 제출 뒤 사장님 확인) 기능이 켜져 있다. 꺼져 있으면 앱은 확인 상자와 확인 대기 글을 숨긴다.',
  })
  deliveryConfirmationEnabled!: boolean;

  @ApiProperty({ type: NoticesModel })
  notices!: NoticesModel;

  @ApiProperty({
    description:
      '이용약관의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409).',
  })
  termsVersion!: string;

  @ApiProperty({
    description:
      '개인정보 처리방침의 현재 버전 이름. /me/consents에 그대로 보낸다(다르면 409).',
  })
  privacyVersion!: string;

  @ApiProperty({
    description:
      '가입 때 만 14세 이상 확인을 받는다. 문서 주소는 서버가 내려 주지 않고 앱의 LEGAL_URL을 쓴다.',
  })
  requireAge14!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '지원하는 최소 앱 버전(x.y.z). 앱이 이보다 낮으면 업데이트 안내 화면만 보인다. 서버가 정하지 않았으면 null(강제 업데이트 없음).',
  })
  minAppVersion!: string | null;

  @ApiProperty({ type: StoreUrlsModel })
  storeUrls!: StoreUrlsModel;
}
