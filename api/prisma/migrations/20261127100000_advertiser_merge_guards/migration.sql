-- 광고주 통합 M7: enum에 BRAND·BRAND_CONTRACT가 남는 동안(정리 판까지) 옛 값이 다시 생기지 않게 DB가 막는다.
ALTER TABLE users ADD CONSTRAINT users_role_not_brand CHECK (role IS DISTINCT FROM 'BRAND');
ALTER TABLE collaborations ADD CONSTRAINT collaborations_kind_store_only
  CHECK (kind = 'STORE_OFFER' OR deleted_at IS NOT NULL);
