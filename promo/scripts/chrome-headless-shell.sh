#!/bin/sh
# Remotion이 내려받은 Chrome Headless Shell을 우회해서 띄우는 래퍼(remotion.config.ts가 브라우저로 지정한다).
#
# 왜 필요한가: 이 머신에서는 Remotion이 바이너리를 바로 띄우면 GPU 프로세스가
# "icudtl.dat not found in bundle"로 죽고 렌더가 Target closed로 실패한다.
# 확인된 것은 두 가지다. (1) 셸을 한 번 거치기만 해서는 소용없다. (2) 데스크톱 폴더 밖에 있는
# 스크립트가 바이너리를 exec하면 정상 동작한다. 그래서 임시 폴더에 한 줄짜리 실행기를 만들어 거친다.
# 원인(macOS 폴더 접근 제한으로 추정)은 확정하지 못했다.
#
# 최초 다운로드: 설정에 브라우저를 지정하면 `remotion browser ensure`는 내려받지 않고 이 파일만 확인하고 끝난다.
# 그래서 바이너리가 없을 때는 `yarn ensure-browser`(ensureBrowser API)로 받는다.
#
# 버전 폴더 이름(158.0.8127.2-remotion-v3 등)은 Remotion을 올리면 바뀌므로 하드코딩하지 않고 가장 새 것을 고른다.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$ROOT/node_modules/.remotion/chrome-headless-shell"

BIN=""
for dir in $(ls -1d "$BASE"/*/ 2>/dev/null | sort -V -r); do
  for candidate in "$dir"*/chrome-headless-shell-*/chrome-headless-shell; do
    if [ -x "$candidate" ]; then
      BIN="$candidate"
      break 2
    fi
  done
done

if [ -z "$BIN" ]; then
  echo "Chrome Headless Shell이 없습니다. 'cd promo && yarn ensure-browser'로 먼저 내려받으세요." >&2
  exit 1
fi

# 실행기는 항상 같은 경로에 둔다. 만들 때는 임시 파일에 쓴 뒤 mv로 바꿔서,
# 동시에 두 번 실행돼도 반쯤 쓰인 파일을 exec하는 일이 없게 한다.
LAUNCHER_DIR="${TMPDIR:-/tmp}"
LAUNCHER="${LAUNCHER_DIR%/}/cora-promo-chrome-launcher.sh"
STAGING="$(mktemp "${LAUNCHER_DIR%/}/cora-promo-chrome-launcher.XXXXXX")" || exit 1
printf '#!/bin/sh\nexec "%s" "$@"\n' "$BIN" > "$STAGING"
chmod +x "$STAGING"
mv -f "$STAGING" "$LAUNCHER"

exec "$LAUNCHER" "$@"
