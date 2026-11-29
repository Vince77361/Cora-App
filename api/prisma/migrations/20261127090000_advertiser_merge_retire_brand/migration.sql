-- 광고주 통합(설계 6.1.1 3번, M4·M6): 옛 브랜드 데이터를 지우지 않고 소프트 삭제하고 역할을 비운다. 다시 돌아도 같다.
-- 장부·결제·지급·환급·감사·알림·회고·초안 표는 건드리지 않는다(법정 보관, 협업이 지워지면 읽는 길이 없다).
-- keep_entries는 deleted_at 칸이 없고 보관함 목록이 협업의 deletedAt으로 거른다(keep.repository.ts:202).
-- BEGIN advertiser-merge-retire-brand
UPDATE conversations SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE matches SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE terms_versions SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE contracts SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND collaboration_id IN (SELECT id FROM collaborations WHERE kind = 'BRAND_CONTRACT');
UPDATE collaborations SET deleted_at = now()
  WHERE kind = 'BRAND_CONTRACT' AND deleted_at IS NULL;
UPDATE campaigns SET status = 'CLOSED', deleted_at = COALESCE(deleted_at, now())
  WHERE status <> 'CLOSED' OR deleted_at IS NULL;
UPDATE brand_profiles SET deleted_at = now() WHERE deleted_at IS NULL;
-- 브랜드의 결정은 늘 campaign_id를 달고 있어 캠페인 조건이 이미 잡는다. 계정 조건은 그 뒤를 받치는 것이다.
-- 브랜드였다가 이미 가게나 크리에이터를 고른 계정은 그 역할로 내린 결정이 살아 있어야 하므로,
-- 브랜드 프로필로 찾는 계정은 역할이 빈 계정(이 파일이 역할을 비운 옛 브랜드, 두 번째 실행용)으로 좁힌다.
UPDATE swipe_decisions SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND (target_kind = 'CAMPAIGN'
      OR campaign_id IS NOT NULL
      OR actor_id IN (SELECT id FROM users WHERE role = 'BRAND')
      OR actor_id IN (SELECT bp.user_id FROM brand_profiles bp JOIN users u ON u.id = bp.user_id WHERE u.role IS NULL));
UPDATE daily_recommendations SET deleted_at = now()
  WHERE deleted_at IS NULL AND (scope = 'BRAND' OR campaign_id IS NOT NULL);
-- 역할은 마지막에 비운다(위 쿼리가 role로 계정을 찾는다).
UPDATE users SET role = NULL WHERE role = 'BRAND';
-- END advertiser-merge-retire-brand
