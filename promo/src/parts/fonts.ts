// NotoSansKR(앱과 같은 서체)을 public/fonts에서 불러온다. 글꼴이 오기 전에 프레임을 찍으면 시스템 서체로 찍혀
// 영상 전체가 어긋나므로, 다 불러올 때까지 렌더를 붙잡아 둔다(delayRender).
import { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';

const FILES = [
  { file: 'NotoSansKR-Bold.otf', weight: '700' },
  { file: 'NotoSansKR-Black.otf', weight: '900' },
] as const;

let loading: Promise<void> | null = null;

// 같은 글꼴을 컴포넌트마다 다시 받지 않게 한 번만 불러온다.
const loadCoraFonts = (): Promise<void> => {
  loading ??= Promise.all(
    FILES.map(async ({ file, weight }) => {
      const face = new FontFace('Noto Sans KR', `url(${staticFile(`fonts/${file}`)})`, { weight });
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
  return loading;
};

export const useCoraFonts = (): void => {
  const [handle] = useState(() => delayRender('Noto Sans KR 불러오는 중'));
  useEffect(() => {
    loadCoraFonts().then(
      () => continueRender(handle),
      (error) => cancelRender(error),
    );
  }, [handle]);
};
