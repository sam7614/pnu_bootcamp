# 부트캠프 웹앱 배포

- 작업 단위를 완료할 때마다 `npm test`와 `npm run build`를 실행하고, 완료한 변경을 커밋해 `origin/main`에 푸시합니다.
- Vercel 프로젝트 `pnu-bootcamp-student-management`에서 해당 커밋의 운영 배포가 `Ready`인지 확인하고 [운영 사이트](https://pnu-bootcamp-student-management.vercel.app)가 열리는지 확인합니다. Git 배포가 실패하면 원인을 확인하고, 필요한 경우 연결된 프로젝트에서 CLI로 운영 배포합니다.
- Supabase 스키마 변경은 `supabase/migrations`에 기록합니다. 운영 DB의 적용 이력과 앱 호환성을 확인한 뒤, 앱이 새 스키마를 필요로 하면 마이그레이션을 먼저 적용하고 검증합니다.
- 실제 학생 기록, 백업, 성적증명서와 상담 음성 원본, 비공개 인증 정보는 GitHub 및 Vercel 배포 파일에서 제외합니다. 실제 학생과 가상 학생은 각자의 Supabase 테이블을 사용합니다.
