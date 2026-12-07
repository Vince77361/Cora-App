// 조회수가 0에서 화면 값까지 올라가는 숫자. 앱 화면에 이미 찍혀 있는 값에서만 멈춘다(앱에 없는 값은 만들지 않는다).

// ease-out 곡선: 처음에 빠르게 올라가고 끝에서 천천히 멈춘다. 마지막 프레임에서는 곡선과 상관없이 target으로 고정해
// 반올림 오차로 화면 값과 한 자리 어긋나는 일이 없게 한다.
export const countUpValue = (frame: number, duration: number, target: number): number => {
  if (frame >= duration - 1) return target;
  if (frame <= 0) return 0;
  const t = frame / (duration - 1);
  const eased = 1 - (1 - t) ** 3;
  return Math.min(target, Math.floor(eased * target));
};

// 앱 화면(G1)은 "12,500회"로 쓴다. 천 단위 쉼표는 로케일에 기대지 않고 직접 넣는다.
export const formatViews = (n: number): string => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}회`;
