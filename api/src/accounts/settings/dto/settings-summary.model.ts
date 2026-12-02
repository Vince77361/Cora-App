import { ApiProperty } from '@nestjs/swagger';

export class SettingsCardModel {
  @ApiProperty({ description: '크리에이터는 활동명, 광고주는 가게 이름.' })
  name!: string;

  @ApiProperty({
    example: '크리에이터 · @moca_reels',
    description:
      '크리에이터는 `크리에이터 · @아이디`(연결이 없으면 `크리에이터`), 광고주는 `광고주`.',
  })
  subtitle!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '크리에이터는 프로필 사진, 광고주는 가게 대표 사진.',
  })
  photoUrl!: string | null;
}

export class SettingsPayoutAccountModel {
  @ApiProperty({ example: '국민', description: '은행의 짧은 이름.' })
  bankName!: string;

  @ApiProperty({ example: '5612' })
  accountLast4!: string;
}

// 계정·설정 첫 화면이 한 번에 그리는 값. 휴대폰 번호는 담지 않는다(앱이 로그인 정보에서 읽는다).
export class SettingsSummaryModel {
  @ApiProperty({ enum: ['STORE', 'CREATOR'] })
  role!: 'STORE' | 'CREATOR';

  @ApiProperty({
    example: '크리에이터',
    description: '`크리에이터` 또는 `광고주`.',
  })
  roleLabel!: string;

  @ApiProperty({ type: SettingsCardModel })
  card!: SettingsCardModel;

  @ApiProperty({
    type: String,
    nullable: true,
    description: '연결된 인스타그램 아이디(@ 없이). 광고주와 미연결은 null.',
  })
  instagramHandle!: string | null;

  @ApiProperty({
    type: 'integer',
    description: '켜진 알림 스위치 수(끌 수 없는 필수 알림은 세지 않는다).',
  })
  notificationsOn!: number;

  @ApiProperty({
    type: SettingsPayoutAccountModel,
    nullable: true,
    description: '지급 계좌. 광고주와 미등록은 null.',
  })
  payoutAccount!: SettingsPayoutAccountModel | null;

  @ApiProperty({ type: 'integer', description: '보관함에 있는 상대 수.' })
  keepCount!: number;

  @ApiProperty({
    example: '다시 만나고 싶은 광고주',
    description:
      '보관함 줄의 이름. 크리에이터는 광고주를, 광고주는 크리에이터를 가리킨다.',
  })
  keepLabel!: string;
}
