-- 블로그 RSS 사진 후보(설계 5-2.3, Ruling 24). 열·enum 값을 더하기만 한다(DROP 없음). 기존 행은 새 열이 모두 null이다.

-- 블로그 본인 확인 코드와 확인 시각. 블로그 아이디가 바뀌거나 지워지면 서버가 둘 다 null로 되돌린다.
ALTER TABLE "creator_profiles" ADD COLUMN "naver_blog_verify_code" TEXT, ADD COLUMN "naver_blog_verified_at" TIMESTAMPTZ(3);

-- 대표 게시물 출처에 네이버 블로그를 더한다. 이 마이그레이션 안에서는 새 값을 쓰지 않는다(같은 트랜잭션에서 쓸 수 없음).
ALTER TYPE "featured_post_source" ADD VALUE 'NAVER_BLOG';

-- 블로그에서 가져온 게시물의 글 주소. 신고가 오면 어느 글에서 왔는지 운영자가 본다. 다른 출처는 null이다.
ALTER TABLE "featured_posts" ADD COLUMN "source_url" TEXT;
