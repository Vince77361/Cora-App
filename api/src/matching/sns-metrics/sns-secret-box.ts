// SNS 토큰을 봉하는 SecretBox의 주입 토큰. 클래스 SecretBox는 CommonModule이 PAYOUT_ACCOUNT_KEY로 만든 하나뿐이라
// 키가 다른 이 상자는 문자열 토큰으로 따로 받는다(한쪽 키가 새도 다른 쪽이 안전하게).
export const SNS_SECRET_BOX = 'SNS_SECRET_BOX';
