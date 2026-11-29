// 03의 짧은 이름: 활동 이름이 "{X}의 …" 꼴이면 X("서윤의 작은 취향" → "서윤"), 아니면 이름 전체다.
// "의"가 이름 안에 들어 있어도(예: "의자 공방") 뒤에 다른 글자가 이어지는 "의 " 꼴일 때만 자른다.
export function shortName(name: string): string {
  const match = /^(.+?)의\s+\S/.exec(name.trim());
  const head = match?.[1]?.trim();
  return head ? head : name;
}
