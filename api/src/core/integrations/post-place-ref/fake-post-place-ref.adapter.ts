import { createHash } from 'node:crypto';
import { naverPlaceIdFromUrl } from './naver-map-link';
import {
  PlaceRef,
  PostPlaceRefError,
  PostPlaceRefPort,
  PostToRead,
} from './post-place-ref.port';

// FakePlaceSearchAdapter의 견본 가게(한그릇 라멘 성수점·합정점)와 같은 이름·주소·좌표를 쓴다.
// 그래야 개발 DB에서 검색으로 만든 가게에 이 견본 글이 맞물려 손으로 흐름을 볼 수 있다.
const SEONGSU = {
  name: '한그릇 라멘 성수점',
  roadAddress: '서울특별시 성동구 성수이로 100 (성수동2가)',
  latitude: 37.5446,
  longitude: 127.0557,
  phone: '0212345678',
};
const HAPJEONG = {
  name: '한그릇 라멘 합정점',
  roadAddress: '서울특별시 마포구 양화로 45 (합정동)',
  latitude: 37.5496,
  longitude: 127.0495,
};
// place-auto 견본의 네이버 플레이스 ID. naver.me/place-auto도 같은 값을 준다.
const SAMPLE_PLACE_ID = '1000000001';

const NAVER_ME_HOST = 'naver.me';

// 가짜 글 읽기. 글 주소(인스타는 캡션)에 든 낱말로 답한다.
// place-auto → AUTO, place-confirm → CONFIRM, place-other → NONE, place-none → 빈 목록, place-fail → unavailable.
export class FakePostPlaceRefAdapter extends PostPlaceRefPort {
  extract(post: PostToRead): Promise<PlaceRef[]> {
    const text = (
      post.platform === 'INSTAGRAM' ? (post.post.caption ?? '') : post.url
    ).toLowerCase();

    if (text.includes('place-fail')) {
      return Promise.reject(new PostPlaceRefError('unavailable'));
    }
    if (text.includes('place-none')) return Promise.resolve([]);
    if (text.includes('place-auto')) {
      return Promise.resolve([
        {
          source: 'NAVER_PLACE',
          externalId: SAMPLE_PLACE_ID,
          ...SEONGSU,
          mentionedHandles: [],
        },
      ]);
    }
    if (text.includes('place-confirm')) {
      // ID 없이 이름이 비슷하고(핵심 `한그릇라멘` 포함) 견본에서 북쪽으로 약 40m 떨어진 좌표.
      return Promise.resolve([
        {
          source: null,
          externalId: null,
          name: '한그릇라멘 성수',
          roadAddress: null,
          latitude: 37.54496,
          longitude: SEONGSU.longitude,
          phone: null,
          mentionedHandles: [],
        },
      ]);
    }
    if (text.includes('place-other')) {
      return Promise.resolve([
        {
          source: null,
          externalId: null,
          ...HAPJEONG,
          phone: null,
          mentionedHandles: [],
        },
      ]);
    }
    return Promise.resolve([]);
  }

  naverPlaceIdOf(mapLink: string): Promise<string | null> {
    let parsed: URL;
    try {
      parsed = new URL(mapLink);
    } catch {
      return Promise.resolve(null);
    }
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === NAVER_ME_HOST
    ) {
      if (mapLink.toLowerCase().includes('place-auto')) {
        return Promise.resolve(SAMPLE_PLACE_ID);
      }
      // 링크마다 ID가 달라야 개발 DB의 여러 가게가 같은 장소로 충돌하지 않는다. 같은 링크는 늘 같은 ID다.
      const digest = createHash('sha256').update(mapLink).digest('hex');
      return Promise.resolve(`1${parseInt(digest.slice(0, 8), 16)}`);
    }
    return Promise.resolve(naverPlaceIdFromUrl(mapLink));
  }

  // 견본 ID(place-auto 꼴 링크)를 주는 링크면 견본 가게를 돌려주고, 그 밖의 링크는 읽지 못한 것으로 null이다.
  async placeOf(mapLink: string): Promise<PlaceRef | null> {
    const id = await this.naverPlaceIdOf(mapLink);
    if (id !== SAMPLE_PLACE_ID) return null;
    return {
      source: 'NAVER_PLACE',
      externalId: id,
      ...SEONGSU,
      mentionedHandles: [],
    };
  }
}
