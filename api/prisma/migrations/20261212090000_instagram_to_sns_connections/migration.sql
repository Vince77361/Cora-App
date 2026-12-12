-- SNS 성과 트래킹 3단계: 인스타그램을 새 연결 길(sns_connections)로 옮긴다(설계 5.6).
-- 직접 SQL에 스키마 이름을 붙이지 않는다(시험은 cora_test, 앱은 public에서 같은 파일을 쓴다).

-- 1) 옛 인스타그램 연결을 새 표로 옮긴다. 옛 행에는 계정 id(ig user id)와 쓸 수 있는 토큰이 없어(가짜 시절 토큰·PAYOUT 키로 봉함)
--    재연결 필요(NEEDS_RECONNECT)로 둔다. 계정 id 자리에는 겹치지 않는 표지 'legacy:{handle}'을 넣는다(handle은 옛 표에서 유일).
--    다시 돌려도 (creator_id, platform) 유일에 걸려 행이 늘지 않는다. db 시험이 BEGIN/END 사이를 다시 실행한다.
-- BEGIN legacy-instagram-move
INSERT INTO "sns_connections" (id, creator_id, platform, external_account_id, handle, scopes,
  access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at,
  status, last_error_code, consented_at, created_at, updated_at)
SELECT gen_random_uuid(), ic.creator_id, 'INSTAGRAM', 'legacy:' || ic.handle, ic.handle, '{}',
  NULL, NULL, NULL, NULL, 'NEEDS_RECONNECT', 'LEGACY_MIGRATED', ic.created_at, now(), now()
FROM "instagram_connections" ic
WHERE ic.deleted_at IS NULL
ON CONFLICT DO NOTHING;
-- 거울 표의 옛 토큰은 더 쓰지 않는다(새 토큰은 sns_connections에만 봉해 둔다).
UPDATE "instagram_connections" SET token_enc = NULL WHERE token_enc IS NOT NULL;
-- END legacy-instagram-move

-- 2) 같은 게시물 재사용 금지를 인스타그램까지 넓힌다(2단계 Q2 (가)의 남은 절반).
--    cora_test에서 인스타그램 (platform, post_key) 중복이 0건임을 확인하고 넣었다. 개발 DB에 중복이 있으면 이 줄이 실패하므로
--    개발 DB에 적용하기 전에 같은 읽기 쿼리로 다시 센다.
--    Prisma 밖의 부분 인덱스다. 다음 migrate dev가 이 인덱스를 DROP하는 줄을 만들면 지운다.
DROP INDEX IF EXISTS "collaborations_sns_post_key";
CREATE UNIQUE INDEX "collaborations_sns_post_key"
  ON "collaborations" ("platform", "post_key")
  WHERE "platform" IN ('INSTAGRAM', 'TIKTOK', 'THREADS') AND "post_key" IS NOT NULL AND "deleted_at" IS NULL;
