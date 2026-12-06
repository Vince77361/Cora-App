#!/usr/bin/env bash
# 서버 이미지의 내용을 확인한다(CI의 image 작업과 deploy 워크플로가 쓴다).
# 쓰는 법: scripts/check-image.sh <이미지 이름 또는 digest>
# 컨테이너를 네트워크 없이(--network none) 띄워 scripts/image-contents.sh를 그 안에서 돌린다.
# 앱을 시작하지 않으므로 환경변수·DB·비밀값이 필요 없다.
set -euo pipefail

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
  echo "사용법: $0 <이미지>" >&2
  exit 2
fi

image="$1"
here="$(cd "$(dirname "$0")" && pwd)"

# 이미지의 기본 사용자(USER)로 뜬 상태에서 검사한다. 기본 ENTRYPOINT는 셸로 바꿔 검사 스크립트를 받는다.
docker run --rm -i --network none --entrypoint sh "$image" -s < "$here/image-contents.sh"

# 같은 확인을 이미지 설정에서도 한다: USER가 비어 있거나 root이면 실패.
user="$(docker image inspect --format '{{.Config.User}}' "$image")"
case "$user" in
  ""|0|root|0:*|root:*)
    echo "실패: 이미지의 USER가 비어 있거나 root예요(Config.User='$user')." >&2
    exit 1
    ;;
esac
echo "이미지 USER: $user"
