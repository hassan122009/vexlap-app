-- Exams and marks: one exam belongs to a group, each student gets a score.

create table if not exists exams (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references schools(id) on delete cascade,
  group_id   uuid not null references classes(id) on delete cascade,
  title      text not null,
  max_score  numeric(6,2) not null default 100 check (max_score > 0),
  exam_date  date not null default current_date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists exams_group_idx on exams (group_id, exam_date desc);

create table if not exists exam_marks (
  id         uuid primary key default gen_random_uuid(),
  exam_id    uuid not null references exams(id) on delete cascade,
  student_id uuid not null references students(id) on delete cascade,
  score      numeric(6,2) not null check (score >= 0),
  note       text,
  created_at timestamptz not null default now(),
  unique (exam_id, student_id)
);
create index if not exists exam_marks_exam_idx on exam_marks (exam_id);

alter table exams enable row level security;
alter table exam_marks enable row level security;

drop policy if exists exams_staff on exams;
create policy exams_staff on exams for all
  using (can_attend(school_id)) with check (can_attend(school_id));
drop policy if exists exams_guardian_read on exams;
create policy exams_guardian_read on exams for select
  using (group_id in (select e.group_id from enrolments e where e.student_id in (select my_student_ids())));

drop policy if exists exam_marks_staff on exam_marks;
create policy exam_marks_staff on exam_marks for all
  using (exam_id in (select id from exams where can_attend(school_id)))
  with check (exam_id in (select id from exams where can_attend(school_id)));
drop policy if exists exam_marks_guardian_read on exam_marks;
create policy exam_marks_guardian_read on exam_marks for select
  using (student_id in (select my_student_ids()));
