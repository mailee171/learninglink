-- =====================================================================
-- 러닝링크 Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 이 파일 내용을 통째로 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 되도록 drop ... if exists 로 시작합니다.
-- (주의: 다시 실행하면 기존 수업 데이터가 모두 지워집니다.)
-- =====================================================================

drop schema if exists private cascade;
create extension if not exists pgcrypto;

drop table if exists public.quiz_answers cascade;
drop table if exists public.quizzes cascade;
drop table if exists public.question_likes cascade;
drop table if exists public.questions cascade;
drop table if exists public.reactions cascade;
drop table if exists public.participants cascade;
drop table if exists public.room_secrets cascade;
drop table if exists public.rooms cascade;

-- ---------- 테이블 ----------

-- 수업방 (누구나 읽을 수 있음. 강사 비밀값은 room_secrets 에 따로 보관)
create table public.rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,
  title          text not null check (char_length(title) between 1 and 60),
  active_quiz_id uuid,
  created_at     timestamptz not null default now(),
  ended_at       timestamptz
);

-- 강사 확인용 비밀값 (읽기 정책 없음: 브라우저에서 절대 조회되지 않음)
create table public.room_secrets (
  room_id       uuid primary key references public.rooms(id) on delete cascade,
  teacher_token uuid not null default gen_random_uuid()
);

-- 입장한 학생
create table public.participants (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 20),
  created_at timestamptz not null default now()
);

-- 반응 버튼 기록
create table public.reactions (
  id             bigint generated always as identity primary key,
  room_id        uuid not null references public.rooms(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  kind           text not null check (kind in ('good', 'what', 'slow')),
  created_at     timestamptz not null default now()
);

-- 익명 질문 (누가 썼는지 저장하지 않음 → 강사도 알 수 없음)
create table public.questions (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 200),
  answered   boolean not null default false,
  created_at timestamptz not null default now()
);

-- 질문 공감 (한 학생이 한 질문에 한 번만)
create table public.question_likes (
  question_id    uuid not null references public.questions(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  room_id        uuid not null references public.rooms(id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (question_id, participant_id)
);

-- 퀴즈 / 이해도 체크
create table public.quizzes (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms(id) on delete cascade,
  kind       text not null check (kind in ('scale', 'ox', 'choice')),
  prompt     text not null check (char_length(prompt) between 1 and 120),
  options    jsonb not null default '[]'::jsonb,
  closed     boolean not null default false,
  created_at timestamptz not null default now()
);

-- 퀴즈 응답 (한 학생이 한 퀴즈에 한 번만)
create table public.quiz_answers (
  quiz_id        uuid not null references public.quizzes(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  room_id        uuid not null references public.rooms(id) on delete cascade,
  answer         text not null check (char_length(answer) between 1 and 40),
  created_at     timestamptz not null default now(),
  primary key (quiz_id, participant_id)
);

create index on public.participants (room_id);
create index on public.reactions (room_id, created_at);
create index on public.questions (room_id);
create index on public.question_likes (room_id);
create index on public.quizzes (room_id);
create index on public.quiz_answers (room_id);

-- ---------- 도우미 함수 ----------

create or replace function public.room_is_open(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from rooms where id = rid and ended_at is null);
$$;

create or replace function public.participant_in_room(pid uuid, rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from participants where id = pid and room_id = rid);
$$;

create or replace function public.assert_teacher(rid uuid, token uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from room_secrets where room_id = rid and teacher_token = token) then
    raise exception '강사 권한이 없습니다.';
  end if;
end;
$$;

-- ---------- 보안 규칙 (Row Level Security) ----------

alter table public.rooms          enable row level security;
alter table public.room_secrets   enable row level security;
alter table public.participants   enable row level security;
alter table public.reactions      enable row level security;
alter table public.questions      enable row level security;
alter table public.question_likes enable row level security;
alter table public.quizzes        enable row level security;
alter table public.quiz_answers   enable row level security;

-- 읽기: room_secrets 를 뺀 모든 표는 읽기 허용
create policy "read rooms"          on public.rooms          for select using (true);
create policy "read participants"   on public.participants   for select using (true);
create policy "read reactions"      on public.reactions      for select using (true);
create policy "read questions"      on public.questions      for select using (true);
create policy "read question_likes" on public.question_likes for select using (true);
create policy "read quizzes"        on public.quizzes        for select using (true);
create policy "read quiz_answers"   on public.quiz_answers   for select using (true);

-- 쓰기: 학생이 직접 넣을 수 있는 것만, 열린 수업방에서만
create policy "add reaction" on public.reactions for insert
  with check (public.room_is_open(room_id) and public.participant_in_room(participant_id, room_id));

create policy "add question" on public.questions for insert
  with check (public.room_is_open(room_id) and answered = false);

create policy "add like" on public.question_likes for insert
  with check (
    public.room_is_open(room_id)
    and public.participant_in_room(participant_id, room_id)
    and exists (select 1 from public.questions q where q.id = question_id and q.room_id = question_likes.room_id)
  );

create policy "add answer" on public.quiz_answers for insert
  with check (
    public.room_is_open(room_id)
    and public.participant_in_room(participant_id, room_id)
    and exists (select 1 from public.quizzes z where z.id = quiz_id and z.room_id = quiz_answers.room_id and not z.closed)
  );
-- rooms, participants, quizzes 의 생성과 수정은 아래 함수로만 합니다.

-- ---------- 함수 (RPC) ----------

-- 강사: 수업방 만들기 → 입장 코드와 강사 비밀값을 돌려줌
create or replace function public.create_room(p_title text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_code  text;
  v_room  uuid;
  v_token uuid;
begin
  loop
    v_code := 'LK-' || (1000 + floor(random() * 9000))::int::text;
    exit when not exists (select 1 from rooms where code = v_code);
  end loop;
  insert into rooms (code, title)
    values (v_code, coalesce(nullif(left(trim(p_title), 60), ''), '오늘의 수업'))
    returning id into v_room;
  insert into room_secrets (room_id) values (v_room) returning teacher_token into v_token;
  return json_build_object('room_id', v_room, 'code', v_code, 'teacher_token', v_token);
end;
$$;

-- 학생: 코드와 이름으로 입장
create or replace function public.join_room(p_code text, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_room rooms;
  v_pid  uuid;
  v_name text := left(trim(p_name), 20);
begin
  select * into v_room from rooms where code = upper(trim(p_code));
  if v_room.id is null then raise exception '입장 코드를 찾을 수 없어요.'; end if;
  if v_room.ended_at is not null then raise exception '이미 끝난 수업이에요.'; end if;
  if coalesce(v_name, '') = '' then raise exception '이름을 입력해 주세요.'; end if;
  insert into participants (room_id, name) values (v_room.id, v_name) returning id into v_pid;
  return json_build_object('room_id', v_room.id, 'participant_id', v_pid, 'title', v_room.title, 'code', v_room.code);
end;
$$;

-- 강사: 퀴즈 시작 (열려 있던 퀴즈는 자동으로 닫힘)
create or replace function public.start_quiz(p_room uuid, p_token uuid, p_kind text, p_prompt text, p_options jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_quiz uuid;
begin
  perform assert_teacher(p_room, p_token);
  if not room_is_open(p_room) then raise exception '끝난 수업이에요.'; end if;
  update quizzes set closed = true where room_id = p_room and not closed;
  insert into quizzes (room_id, kind, prompt, options)
    values (p_room, p_kind, left(trim(p_prompt), 120), coalesce(p_options, '[]'::jsonb))
    returning id into v_quiz;
  update rooms set active_quiz_id = v_quiz where id = p_room;
  return v_quiz;
end;
$$;

-- 강사: 퀴즈 마감
create or replace function public.close_quiz(p_room uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher(p_room, p_token);
  update quizzes set closed = true where room_id = p_room and not closed;
  update rooms set active_quiz_id = null where id = p_room;
end;
$$;

-- 강사: 질문 답변 완료 표시
create or replace function public.set_answered(p_room uuid, p_token uuid, p_question uuid, p_answered boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher(p_room, p_token);
  update questions set answered = p_answered where id = p_question and room_id = p_room;
end;
$$;

-- 강사: 수업 끝내기
create or replace function public.end_room(p_room uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform assert_teacher(p_room, p_token);
  update quizzes set closed = true where room_id = p_room and not closed;
  update rooms set ended_at = now(), active_quiz_id = null where id = p_room;
end;
$$;

grant execute on function public.create_room(text)                                to anon, authenticated;
grant execute on function public.join_room(text, text)                            to anon, authenticated;
grant execute on function public.start_quiz(uuid, uuid, text, text, jsonb)        to anon, authenticated;
grant execute on function public.close_quiz(uuid, uuid)                           to anon, authenticated;
grant execute on function public.set_answered(uuid, uuid, uuid, boolean)          to anon, authenticated;
grant execute on function public.end_room(uuid, uuid)                             to anon, authenticated;

-- ---------- 실시간 전달 켜기 ----------
alter publication supabase_realtime add table
  public.rooms, public.participants, public.reactions, public.questions,
  public.question_likes, public.quizzes, public.quiz_answers;

-- ---------- 도우미 함수를 공개 API 밖(private 스키마)으로 옮기기 ----------
create schema if not exists private;
grant usage on schema private to anon, authenticated;
alter function public.room_is_open(uuid) set schema private;
alter function public.participant_in_room(uuid, uuid) set schema private;
alter function public.assert_teacher(uuid, uuid) set schema private;
revoke execute on function private.assert_teacher(uuid, uuid) from public, anon, authenticated;
alter function public.start_quiz(uuid, uuid, text, text, jsonb) set search_path = public, private;
alter function public.close_quiz(uuid, uuid) set search_path = public, private;
alter function public.set_answered(uuid, uuid, uuid, boolean) set search_path = public, private;
alter function public.end_room(uuid, uuid) set search_path = public, private;
-- (정책은 함수 OID를 따라가므로 자동으로 private 함수를 가리킵니다)
