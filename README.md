# 러닝링크 (LearningLink)

화면 너머의 강사와 학생을 실시간으로 잇는 온라인 강의 상호작용 서비스입니다.

- 사이트: https://learninglink.vercel.app
- 강사 화면: https://learninglink.vercel.app/teacher.html
- 학생 화면: https://learninglink.vercel.app/student.html

## 핵심 가치

온라인 강의에서 보이지 않던 학생의 반응, 이해도, 질문을 강사가 실시간으로 볼 수 있게 합니다.

## 핵심 기능

1. **실시간 퀴즈와 이해도 체크:** 강사가 질문을 보내면 학생 응답이 그래프로 바로 모입니다.
2. **원클릭 반응 버튼:** 👍 이해했어요, ❓ 모르겠어요, 🐢 천천히 해주세요
3. **익명 질문 게시판:** 작성자를 저장하지 않습니다. 공감이 많은 질문이 위로 올라옵니다.
4. **참여 기록 리포트:** 수업이 끝나면 학생별 기록을 CSV 파일로 내려받습니다.

학생은 회원가입 없이 입장 코드와 이름만으로 참여합니다.

## 사용 방법

1. 강사가 강사 화면에서 수업방을 만들면 입장 코드(예: LK-4821)가 생깁니다.
2. 학생은 학생 화면에서 입장 코드와 이름을 넣고 들어옵니다.
3. 강사는 반응, 퀴즈 결과, 질문을 보며 수업 속도를 조절합니다.

## 기술 구성

- 화면: HTML, CSS, JavaScript (빌드 도구 없음)
- 실시간 데이터: Supabase (Postgres, Realtime, Row Level Security)
- 배포: Vercel (GitHub `main` 브랜치에 올리면 자동 배포)

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html`, `style.css`, `script.js` | 랜딩페이지 |
| `teacher.html`, `teacher.js` | 강사 화면 |
| `student.html`, `student.js` | 학생 화면 |
| `common.js`, `app.css` | 강사와 학생 화면의 공통 코드와 디자인 |
| `config.js` | Supabase 연결 정보 (공개용 anon 키만 넣습니다) |
| `supabase/schema.sql` | 데이터베이스 표, 보안 규칙, 함수 |

## 직접 설치하려면

1. Supabase에서 새 프로젝트를 만듭니다.
2. SQL Editor에서 `supabase/schema.sql`을 실행합니다.
3. `config.js`에 Project URL과 anon 키를 넣습니다.
4. 폴더를 아무 정적 호스팅(Vercel 등)에 올립니다.
