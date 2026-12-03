import { isValidSourceLinkUrl } from '../../../accounts/stores/source-link-rules';
import { placeKeyOf } from './place-key';
import {
  NaverLocalItem,
  branchLabelOf,
  displayCategory,
  industryOf,
  mapLinkOf,
  parseCoordinate,
  splitAddress,
  stripTitle,
  toCandidate,
} from './naver-place.mapper';

function item(overrides: Partial<NaverLocalItem> = {}): NaverLocalItem {
  return {
    title: '<b>한그릇</b> 라멘 성수점',
    link: 'https://example.com',
    category: '음식점>일식>라멘',
    description: '',
    telephone: '',
    address: '서울특별시 성동구 성수동2가 273-1',
    roadAddress: '서울특별시 성동구 성수이로 100',
    mapx: '1270557000',
    mapy: '375446000',
    ...overrides,
  };
}

describe('stripTitle', () => {
  it('strips bold tags and decodes entities from the title', () => {
    expect(stripTitle('<b>한그릇</b> 라멘 &amp; 카페 &lt;본점&gt;')).toBe(
      '한그릇 라멘 & 카페 <본점>',
    );
    expect(
      stripTitle('&quot;달빛&quot; &#39;이자카야&#39; &apos;2호&apos;'),
    ).toBe("\"달빛\" '이자카야' '2호'");
  });

  it('collapses whitespace, trims and cuts at 30 characters', () => {
    expect(stripTitle('  한그릇 \t  라멘  ')).toBe('한그릇 라멘');
    expect(stripTitle('가'.repeat(40))).toBe('가'.repeat(30));
  });

  it('trims the end after cutting at 30 characters', () => {
    expect(stripTitle('가'.repeat(29) + ' 나다')).toBe('가'.repeat(29));
  });

  it('removes control characters such as NUL', () => {
    expect(stripTitle('한그릇\u0000 라멘\u0007')).toBe('한그릇 라멘');
  });

  it('finishes quickly on a huge title full of unclosed tags', () => {
    const started = Date.now();
    expect(stripTitle('<'.repeat(60000))).toBeDefined();
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('does not decode entities twice', () => {
    expect(stripTitle('a &amp;lt; b')).toBe('a &lt; b');
  });
});

describe('displayCategory', () => {
  it('uses the last segment of the category as the display label', () => {
    expect(displayCategory('음식점>일식>라멘')).toBe('라멘');
    expect(displayCategory('카페,디저트>카페')).toBe('카페');
    expect(displayCategory('음식점 > 한식 ')).toBe('한식');
  });

  it('returns null for an empty category and cuts at 20 characters', () => {
    expect(displayCategory('')).toBeNull();
    expect(displayCategory('   ')).toBeNull();
    expect(displayCategory('음식점>' + '가'.repeat(30))).toBe('가'.repeat(20));
  });
});

describe('industryOf', () => {
  it('returns null for an empty category and OTHER for an unknown one', () => {
    expect(industryOf('')).toBeNull();
    expect(industryOf('  ')).toBeNull();
    expect(industryOf('세탁소')).toBe('OTHER');
  });

  it('maps drinking places to ALCOHOL before restaurants', () => {
    expect(industryOf('음식점>이자카야')).toBe('ALCOHOL');
    expect(industryOf('음식점>술집>와인바')).toBe('ALCOHOL');
    expect(industryOf('Bar')).toBe('ALCOHOL');
    expect(industryOf('음식점>한식')).toBe('FOOD_CAFE');
  });

  it('does not treat every word containing 바 as a bar', () => {
    expect(industryOf('바')).toBe('ALCOHOL');
    expect(industryOf('음식점>바베큐')).toBe('FOOD_CAFE');
  });

  it('maps the other rows of the industry table', () => {
    expect(industryOf('카페,디저트>카페')).toBe('FOOD_CAFE');
    expect(industryOf('미용>헤어샵')).toBe('BEAUTY');
    expect(industryOf('쇼핑>패션>의류')).toBe('FASHION');
    expect(industryOf('쇼핑>주얼리')).toBe('ACCESSORY');
    expect(industryOf('쇼핑>인테리어소품')).toBe('LIVING');
    expect(industryOf('쇼핑>정육점')).toBe('GROCERY');
    expect(industryOf('쇼핑>휴대폰')).toBe('DIGITAL');
    expect(industryOf('스포츠>필라테스')).toBe('HEALTH');
  });

  it('ignores spaces and case when matching', () => {
    expect(industryOf('와인 바')).toBe('ALCOHOL');
    expect(industryOf('패 스 트 푸 드')).toBe('FOOD_CAFE');
  });
});

describe('parseCoordinate', () => {
  it('uses a decimal coordinate as it is', () => {
    expect(parseCoordinate('127.0557', '37.5446')).toEqual({
      latitude: 37.5446,
      longitude: 127.0557,
    });
  });

  it('treats a coordinate without a decimal point as degrees times 1e7', () => {
    const result = parseCoordinate('1270557000', '375446000');
    expect(result.longitude).toBeCloseTo(127.0557, 6);
    expect(result.latitude).toBeCloseTo(37.5446, 6);
  });

  it('drops coordinates outside Korea', () => {
    expect(parseCoordinate('37.5', '127.0')).toEqual({
      latitude: null,
      longitude: null,
    });
    expect(parseCoordinate('127.0', '40.1')).toEqual({
      latitude: null,
      longitude: null,
    });
    expect(parseCoordinate('1270557000', '3754460000')).toEqual({
      latitude: null,
      longitude: null,
    });
  });

  it('keeps the edges of the Korean range and drops just outside it', () => {
    for (const [lng, lat] of [
      ['124.0', '33.0'],
      ['132.0', '39.0'],
      ['124.0', '39.0'],
      ['132.0', '33.0'],
    ]) {
      expect(parseCoordinate(lng, lat)).toEqual({
        latitude: Number(lat),
        longitude: Number(lng),
      });
    }
    const none = { latitude: null, longitude: null };
    expect(parseCoordinate('127.0', '32.99')).toEqual(none);
    expect(parseCoordinate('127.0', '39.01')).toEqual(none);
    expect(parseCoordinate('123.99', '37.0')).toEqual(none);
    expect(parseCoordinate('132.01', '37.0')).toEqual(none);
  });

  it('drops both values when either is not a number', () => {
    expect(parseCoordinate('', '37.5')).toEqual({
      latitude: null,
      longitude: null,
    });
    expect(parseCoordinate('127.0', 'abc')).toEqual({
      latitude: null,
      longitude: null,
    });
    expect(parseCoordinate('127.0abc', '37.5')).toEqual({
      latitude: null,
      longitude: null,
    });
  });
});

describe('splitAddress', () => {
  it('splits a jibun address into sido, sigungu and neighborhood', () => {
    expect(splitAddress('서울특별시 성동구 성수동2가 273-1')).toEqual({
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      neighborhood: '성수동2가',
    });
  });

  it('expands abbreviated sido names', () => {
    expect(splitAddress('서울 마포구 합정동 1').regionSido).toBe('서울특별시');
    expect(splitAddress('경기 수원시 팔달구 인계동 1').regionSido).toBe(
      '경기도',
    );
    expect(splitAddress('강원 춘천시 효자동 1').regionSido).toBe(
      '강원특별자치도',
    );
    expect(splitAddress('전북 전주시 완산구 중앙동 1').regionSido).toBe(
      '전북특별자치도',
    );
    expect(splitAddress('제주 제주시 연동 1').regionSido).toBe(
      '제주특별자치도',
    );
    expect(splitAddress('충남 천안시 동남구 신부동 1').regionSido).toBe(
      '충청남도',
    );
  });

  it('keeps a two-part city and district as one sigungu', () => {
    expect(splitAddress('경기도 성남시 분당구 정자동 178-1')).toEqual({
      regionSido: '경기도',
      regionSigungu: '성남시 분당구',
      neighborhood: '정자동',
    });
  });

  it('keeps a plain city as the sigungu', () => {
    expect(splitAddress('경기도 수원시 인계동 1')).toEqual({
      regionSido: '경기도',
      regionSigungu: '수원시',
      neighborhood: '인계동',
    });
  });

  it('leaves the sido empty when it is not in the list but fills the rest', () => {
    expect(splitAddress('몽땅시 성동구 성수동2가 1')).toEqual({
      regionSido: null,
      regionSigungu: '성동구',
      neighborhood: '성수동2가',
    });
  });

  it('picks the first segment ending in eup, myeon, dong, ga or ri', () => {
    expect(splitAddress('경기도 양평군 양평읍 1').neighborhood).toBe('양평읍');
    expect(splitAddress('경기도 양평군 용문면 1').neighborhood).toBe('용문면');
    expect(splitAddress('강원특별자치도 홍천군 화촌면 송정리 1')).toEqual({
      regionSido: '강원특별자치도',
      regionSigungu: '홍천군',
      neighborhood: '화촌면',
    });
  });

  it('leaves only the fields it cannot split as null', () => {
    expect(splitAddress('')).toEqual({
      regionSido: null,
      regionSigungu: null,
      neighborhood: null,
    });
    expect(splitAddress('서울특별시 성동구 성수이로 100')).toEqual({
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      neighborhood: null,
    });
    expect(splitAddress('세종특별자치시 조치원읍 신흥리 1')).toEqual({
      regionSido: '세종특별자치시',
      regionSigungu: null,
      neighborhood: '조치원읍',
    });
  });
});

describe('branchLabelOf', () => {
  it('uses the last word of the title when it ends in 점', () => {
    expect(branchLabelOf('스타벅스 성수역점')).toBe('성수역점');
    expect(branchLabelOf('한그릇 라멘 성수점')).toBe('성수점');
  });

  it('returns null when the last word does not end in 점', () => {
    expect(branchLabelOf('한그릇 분식')).toBeNull();
    expect(branchLabelOf('한그릇 라멘 성수')).toBeNull();
  });

  it('returns null for a one-word name even if it ends in 점', () => {
    expect(branchLabelOf('한그릇')).toBeNull();
    expect(branchLabelOf('성수점')).toBeNull();
  });

  it('returns null instead of cutting when the last word is over 12 characters', () => {
    expect(branchLabelOf('한그릇 ' + '가'.repeat(12) + '점')).toBeNull();
    expect(branchLabelOf('한그릇 ' + '가'.repeat(11) + '점')).toBe(
      '가'.repeat(11) + '점',
    );
  });

  it('does not depend on what the user typed, so the label always equals the end of the name', () => {
    const title = '스타벅스 성수역점';
    expect(title.endsWith(branchLabelOf(title) ?? '\u0000')).toBe(true);
  });
});

describe('splitAddress with a parenthesized neighborhood', () => {
  it('reads the neighborhood from a road address token such as (성수동2가)', () => {
    expect(splitAddress('서울특별시 성동구 성수이로 100 (성수동2가)')).toEqual({
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      neighborhood: '성수동2가',
    });
  });

  it('strips the comma and parentheses around the neighborhood', () => {
    expect(
      splitAddress('서울특별시 성동구 성수이로 100, 1층 (성수동2가)')
        .neighborhood,
    ).toBe('성수동2가');
  });
});

describe('mapLinkOf', () => {
  it('builds a naver map search link that passes the source link rules', () => {
    const withArea = mapLinkOf('한그릇 라멘', '성수동');
    expect(withArea).toBe(
      'https://map.naver.com/p/search/' +
        encodeURIComponent('성수동 한그릇 라멘'),
    );
    expect(isValidSourceLinkUrl('NAVER_MAP', withArea)).toBe(true);
    const withoutArea = mapLinkOf('한그릇 라멘', null);
    expect(withoutArea).toBe(
      'https://map.naver.com/p/search/' + encodeURIComponent('한그릇 라멘'),
    );
    expect(isValidSourceLinkUrl('NAVER_MAP', withoutArea)).toBe(true);
  });

  it('stays within 500 characters for the longest name and area', () => {
    const link = mapLinkOf('가'.repeat(30), '나'.repeat(20));
    expect(link.length).toBeLessThanOrEqual(500);
    expect(isValidSourceLinkUrl('NAVER_MAP', link)).toBe(true);
  });

  it('drops the area when name plus area would exceed 500 characters', () => {
    const name = '가'.repeat(30);
    const link = mapLinkOf(name, '나'.repeat(50));
    expect(link).toBe(
      'https://map.naver.com/p/search/' + encodeURIComponent(name),
    );
    expect(link.length).toBeLessThanOrEqual(500);
    expect(isValidSourceLinkUrl('NAVER_MAP', link)).toBe(true);
  });
});

describe('toCandidate', () => {
  it('maps a full item to a candidate', () => {
    const candidate = toCandidate(item());
    expect(candidate).toMatchObject({
      placeKey: placeKeyOf(
        '한그릇 라멘 성수점',
        '서울특별시 성동구 성수이로 100',
      ),
      name: '한그릇 라멘 성수점',
      category: '라멘',
      industry: 'FOOD_CAFE',
      address: '서울특별시 성동구 성수이로 100',
      neighborhood: '성수동2가',
      regionSido: '서울특별시',
      regionSigungu: '성동구',
      branchLabel: '성수점',
      mapLink:
        'https://map.naver.com/p/search/' +
        encodeURIComponent('성수동2가 한그릇 라멘 성수점'),
    });
    expect(candidate?.latitude).toBeCloseTo(37.5446, 6);
    expect(candidate?.longitude).toBeCloseTo(127.0557, 6);
  });

  it('keeps only digits of the telephone and drops an unusable one', () => {
    expect(toCandidate(item({ telephone: '02-1234-5678' }))?.telephone).toBe(
      '0212345678',
    );
    expect(toCandidate(item({ telephone: '+82 2-1234-5678' }))?.telephone).toBe(
      '0212345678',
    );
    expect(toCandidate(item({ telephone: '' }))?.telephone).toBeNull();
    expect(toCandidate(item({ telephone: '1588' }))?.telephone).toBeNull();
    expect(toCandidate(item({ telephone: '전화 없음' }))?.telephone).toBeNull();
  });

  it('falls back to the jibun address when there is no road address', () => {
    const candidate = toCandidate(item({ roadAddress: '' }));
    expect(candidate?.address).toBe('서울특별시 성동구 성수동2가 273-1');
  });

  it('splits the road address when the jibun address is empty', () => {
    const candidate = toCandidate(
      item({ address: '', roadAddress: '서울특별시 성동구 성수이로 100' }),
    );
    expect(candidate?.regionSido).toBe('서울특별시');
    expect(candidate?.regionSigungu).toBe('성동구');
    expect(candidate?.neighborhood).toBeNull();
  });

  it('reads the parenthesized neighborhood of a road address when the jibun address is empty', () => {
    const candidate = toCandidate(
      item({
        address: '',
        roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
      }),
    );
    expect(candidate?.neighborhood).toBe('성수동2가');
    expect(candidate?.mapLink).toContain(encodeURIComponent('성수동2가'));
  });

  it('labels a real-shaped title by its last word whatever the user typed', () => {
    const candidate = toCandidate(item({ title: '<b>스타벅스</b> 성수역점' }));
    expect(candidate?.name).toBe('스타벅스 성수역점');
    expect(candidate?.branchLabel).toBe('성수역점');
  });

  it('returns null when neither name nor address is available', () => {
    expect(toCandidate(item({ title: '<b></b>' }))).toBeNull();
    expect(toCandidate(item({ address: '', roadAddress: '' }))).toBeNull();
  });

  it('keeps empty values empty instead of guessing', () => {
    const candidate = toCandidate(item({ category: '', mapx: '', mapy: '' }));
    expect(candidate?.category).toBeNull();
    expect(candidate?.industry).toBeNull();
    expect(candidate?.latitude).toBeNull();
    expect(candidate?.longitude).toBeNull();
  });

  it('returns null when the item itself is not an object', () => {
    expect(toCandidate(null)).toBeNull();
    expect(toCandidate(undefined)).toBeNull();
    expect(toCandidate('x' as never)).toBeNull();
    expect(toCandidate(42 as never)).toBeNull();
  });

  it('treats number fields as empty instead of crashing', () => {
    const broken = {
      title: 123,
      address: 456,
      roadAddress: 789,
      category: 1,
      mapx: 127,
      mapy: 37,
    } as unknown as NaverLocalItem;
    expect(toCandidate(broken)).toBeNull();
    const partial = {
      ...item(),
      category: 1,
      mapx: 127.05,
      mapy: 37.54,
    } as unknown as NaverLocalItem;
    const candidate = toCandidate(partial);
    expect(candidate?.category).toBeNull();
    expect(candidate?.industry).toBeNull();
    expect(candidate?.latitude).toBeNull();
    expect(candidate?.longitude).toBeNull();
  });

  it('cuts the address at 100 characters and trims its end', () => {
    const long = toCandidate(
      item({ roadAddress: '서울특별시 성동구 ' + '가'.repeat(200) }),
    );
    expect(long?.address).toHaveLength(100);
    const spaced = toCandidate(
      item({ roadAddress: '가'.repeat(99) + ' 나다' }),
    );
    expect(spaced?.address).toBe('가'.repeat(99));
  });

  it('cuts a very long neighborhood at 50 characters', () => {
    const candidate = toCandidate(
      item({ address: '서울특별시 성동구 ' + '가'.repeat(80) + '동 1' }),
    );
    expect(candidate?.neighborhood).toHaveLength(50);
    expect(candidate?.mapLink.length).toBeLessThanOrEqual(500);
    expect(isValidSourceLinkUrl('NAVER_MAP', candidate?.mapLink ?? '')).toBe(
      true,
    );
  });

  it('survives fields that are missing or not strings', () => {
    const broken = {
      title: '한그릇 라멘',
      address: '서울특별시 성동구 성수동2가 1',
    } as unknown as NaverLocalItem;
    const candidate = toCandidate(broken);
    expect(candidate?.name).toBe('한그릇 라멘');
    expect(candidate?.category).toBeNull();
    expect(candidate?.latitude).toBeNull();
  });
});
