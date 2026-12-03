import { branchLabelOf, mapLinkOf } from './naver-place.mapper';
import { placeKeyOf } from './place-key';
import {
  PlaceCandidate,
  PlaceSearchError,
  PlaceSearchPort,
} from './place-search.port';

const MAX_RESULTS = 5;

// branchLabel은 견본에 적지 않는다. 실제 매핑과 같은 함수(제목의 마지막 마디)로 구해야 둘이 어긋나지 않는다.
type Sample = Omit<PlaceCandidate, 'placeKey' | 'mapLink' | 'branchLabel'>;

// 실제 네이버 검색 전까지 쓰는 견본 가게. 실제 응답 모양을 따른다: 이름 끝에 지점이 붙고(한그릇 라멘 성수점·합정점은 F7 지점 고르기),
// 주소는 정식 시·도 이름에 도로명 뒤 괄호로 동네가 붙는다.
const SAMPLES: readonly Sample[] = [
  {
    name: '한그릇 라멘 성수점',
    category: '라멘',
    industry: 'FOOD_CAFE',
    address: '서울특별시 성동구 성수이로 100 (성수동2가)',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    latitude: 37.5446,
    longitude: 127.0557,
    // 게시글 견본(fake-post-place-ref)의 한그릇 라멘 성수점 전화와 같다. 손으로 전화 신호를 볼 수 있다.
    telephone: '0212345678',
  },
  {
    name: '한그릇 라멘 합정점',
    category: '라멘',
    industry: 'FOOD_CAFE',
    address: '서울특별시 마포구 양화로 45 (합정동)',
    neighborhood: '합정동',
    regionSido: '서울특별시',
    regionSigungu: '마포구',
    latitude: 37.5496,
    longitude: 127.0495,
    telephone: null,
  },
  {
    name: '한그릇 분식',
    category: '분식',
    industry: 'FOOD_CAFE',
    address: '서울특별시 성동구 아차산로 33 (성수동1가)',
    neighborhood: '성수동1가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    latitude: 37.5421,
    longitude: 127.0562,
    telephone: null,
  },
  {
    name: '하루 카페',
    category: '카페',
    industry: 'FOOD_CAFE',
    address: '서울특별시 성동구 서울숲2길 10 (성수동1가)',
    neighborhood: '성수동1가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    latitude: 37.5471,
    longitude: 127.0437,
    telephone: null,
  },
  {
    // 민감 업종(ALCOHOL) 견본: 업종 확인 화면을 손으로 볼 수 있게 한다.
    name: '달빛 이자카야',
    category: '이자카야',
    industry: 'ALCOHOL',
    address: '서울특별시 성동구 연무장길 20 (성수동2가)',
    neighborhood: '성수동2가',
    regionSido: '서울특별시',
    regionSigungu: '성동구',
    latitude: 37.5434,
    longitude: 127.0545,
    telephone: null,
  },
];

function squash(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

// 가짜 장소 검색. 이름에 fail이 있으면 오류, none이 있으면 빈 목록을 돌려 모든 화면을 손으로 볼 수 있게 한다.
export class FakePlaceSearchAdapter extends PlaceSearchPort {
  search(query: string, area?: string): Promise<PlaceCandidate[]> {
    const text = squash(query);
    if (text.includes('fail')) {
      return Promise.reject(new PlaceSearchError());
    }
    if (text.includes('none')) return Promise.resolve([]);

    const wantedArea = area ? squash(area) : '';
    const found = SAMPLES.filter((sample) => {
      const name = squash(sample.name);
      return name.includes(text) || text.includes(name);
    })
      .filter(
        (sample) =>
          wantedArea === '' ||
          squash(`${sample.address}${sample.neighborhood ?? ''}`).includes(
            wantedArea,
          ),
      )
      .slice(0, MAX_RESULTS)
      .map((sample) => ({
        ...sample,
        branchLabel: branchLabelOf(sample.name),
        placeKey: placeKeyOf(sample.name, sample.address),
        // 실제 매핑처럼 사용자가 친 동네가 아니라 후보의 동네를 쓴다(지점마다 링크가 달라진다).
        mapLink: mapLinkOf(sample.name, sample.neighborhood),
      }));
    return Promise.resolve(found);
  }
}
