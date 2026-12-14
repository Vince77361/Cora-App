// 클릭으로 세지 않는 User-Agent. 검색 로봇, 메신저·SNS의 링크 미리보기, 스크립트 클라이언트다.
// 독자는 늘 가게로 보내고(302), 여기에 걸린 요청은 세기만 하지 않는다. 목록은 이 파일 한 곳에만 둔다.
//
// 일부러 넣지 않은 것: 카카오톡·네이버 앱 안의 브라우저(`KAKAOTALK`, `NAVER(inapp`)는 사람이 누른 클릭이다.
// 카카오톡의 미리보기 로봇은 `kakaotalk-scrap`이라 그것만 막는다.
const KNOWN_ROBOTS: readonly string[] = [
  // 검색 로봇
  'googlebot',
  'bingbot',
  'yeti', // 네이버
  'naverbot',
  'daumoa', // 다음
  'baiduspider',
  'yandex',
  'duckduckbot',
  'applebot',
  'petalbot',
  'semrushbot',
  'ahrefsbot',
  'mj12bot',
  // 링크 미리보기
  'kakaotalk-scrap',
  'facebookexternalhit',
  'facebot',
  'twitterbot',
  'slackbot',
  'telegrambot',
  'discordbot',
  'linkedinbot',
  'whatsapp',
  'skypeuripreview',
  'embedly',
  // Pinterest 앱의 인앱 브라우저 UA에도 'Pinterest'가 들어 있어 미리보기 로봇(Pinterestbot)만 막는다.
  // 일반 'bot' 정규식은 앞이 글자면 잡지 못하므로 이름을 직접 적는다.
  'pinterestbot',
  // 스크립트·헤드리스 클라이언트
  'headlesschrome',
  'phantomjs',
  'curl/',
  'wget/',
  'python-requests',
  'python-urllib',
  'go-http-client',
];

// 위 목록에 없는 로봇을 잡는 일반 표지. 'bot'은 앞뒤가 글자가 아닐 때만 본다(Cubot 같은 기기 이름을 막지 않으려는 것이다).
const GENERIC_ROBOT = /(^|[^a-z])bot([^a-z]|$)|crawl|spider|slurp/;

export function isRobotUserAgent(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  return (
    KNOWN_ROBOTS.some((name) => ua.includes(name)) || GENERIC_ROBOT.test(ua)
  );
}
