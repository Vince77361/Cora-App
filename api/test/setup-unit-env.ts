// 단위 시험 프로세스의 공통 준비. 개발자 셸에 배포 환경 값이 있어도 시험이 흔들리지 않게 지운다
// (DEPLOY_ENV가 있으면 NODE_ENV=production을 요구해 시작을 거부하고, ALLOW_FAKE_ADAPTERS는 스테이징 전용이다).
// e2e는 test/setup-env.ts가 같은 일을 한다.
delete process.env.DEPLOY_ENV;
delete process.env.ALLOW_FAKE_ADAPTERS;
