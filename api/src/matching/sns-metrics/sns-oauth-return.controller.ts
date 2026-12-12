import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../core/auth/public.decorator';

const APP_CALLBACK = 'cora://sns-callback';
// 인스타그램이 돌려주는 code는 1시간짜리 1회용이고, 형식이 정해져 있지 않아 문자 집합과 길이만 본다.
const CODE_PATTERN = /^[A-Za-z0-9._-]{1,1024}$/;
// state는 base64url 두 덩이를 '.'로 이은 서명 값이다(oauth-state.ts).
const STATE_PATTERN = /^[A-Za-z0-9._-]{1,2048}$/;
// 인스타그램이 redirect_uri 끝에 `#_`를 붙이는 경우가 있다. 조각(fragment)은 서버에 오지 않지만,
// 쿼리 값 끝에 실려 오면 검증 전에 잘라 낸다.
const TRAILING_FRAGMENT = /#_$/;

function appUrl(params: Record<string, string>): string {
  return `${APP_CALLBACK}?${new URLSearchParams(params).toString()}`;
}

// 문자열 하나일 때만 값으로 본다(같은 키가 여러 번 오면 배열, 중첩 쿼리는 객체가 된다).
function single(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// 인스타그램 동의 화면이 돌아오는 https 주소. 인스타그램은 앱 딥링크(cora://)를 돌아올 주소로 받지 않아서,
// 이 주소가 code·state를 앱 딥링크로 한 번 넘겨 준다. 연결 완료는 여기서 하지 않는다: 이 주소는 로그인이 없어서,
// 서버가 남의 code로 연결을 만들면 내 계정에 남의 인스타그램이 붙는 로그인 CSRF가 된다. 앱이 로그인 상태로
// complete를 불러야 state에 묶인 사용자와 맞춰 볼 수 있다. 그래서 DB를 보지 않고 state 서명도 여기서 검증하지 않는다(모양만 본다).
// 요청 수 제한은 그대로 둔다(사용자가 브라우저로 여는 주소이고, 플랫폼 서버가 부르는 통지가 아니다).
@ApiExcludeController()
@Controller('sns/oauth/instagram')
export class SnsOauthReturnController {
  @Public()
  @Get('callback')
  callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Query('error') error: unknown,
    @Res() res: Response,
  ): void {
    // 주소에 code가 실리므로 캐시와 Referer로 새지 않게 한다.
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const cleanCode = single(code)?.replace(TRAILING_FRAGMENT, '');
    const cleanState = single(state);
    const ok =
      error === undefined &&
      cleanCode !== undefined &&
      cleanState !== undefined &&
      CODE_PATTERN.test(cleanCode) &&
      STATE_PATTERN.test(cleanState);

    // 거절·취소·잘못된 값은 이유를 가리지 않고 같은 실패로 돌려보낸다(앱은 실패 문구만 보인다).
    res.redirect(
      302,
      ok
        ? appUrl({
            platform: 'instagram',
            code: cleanCode,
            state: cleanState,
          })
        : appUrl({ platform: 'instagram', error: 'denied' }),
    );
  }
}
