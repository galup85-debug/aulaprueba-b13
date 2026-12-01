-- AulaPrueba B-13 v7.0. Ejecutar después de actualizacion_v60.sql.
begin;
alter table public.qx_exams add column if not exists levels smallint[] not null default '{}'::smallint[]
 check (levels <@ array[1,2,3,4]::smallint[] and array_position(levels,null) is null and cardinality(levels)<=4);
-- Las pruebas antiguas se mantienen sin nivel asignado.
create table if not exists public.qx_teacher_preferences (
 teacher_id uuid primary key references auth.users(id) on delete cascade,
 preferences jsonb not null default '{}'::jsonb check(jsonb_typeof(preferences)='object' and octet_length(preferences::text)<=10000)
);
alter table public.qx_teacher_preferences enable row level security;
revoke all on public.qx_teacher_preferences from public,anon,authenticated;
grant select,insert,update on public.qx_teacher_preferences to authenticated;
drop policy if exists qx_preferences_owner on public.qx_teacher_preferences;
create policy qx_preferences_owner on public.qx_teacher_preferences for all to authenticated
 using (teacher_id=(select auth.uid())) with check (teacher_id=(select auth.uid()));
create or replace function public.qx_duplicate_exam(p_exam uuid,p_title text,p_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare src public.qx_exams%rowtype; dst uuid;
begin
 if auth.uid() is null then raise exception 'Acceso denegado'; end if;
 select * into src from public.qx_exams where id=p_exam and teacher_id=auth.uid() for share;
 if not found then raise exception 'Evaluación no encontrada o sin autorización'; end if;
 insert into public.qx_exams(teacher_id,title,description,code,duration_minutes,status,exigencia,resultado_inmediato,shuffle_questions,shuffle_options,integrity,levels)
 values(auth.uid(),trim(p_title),src.description,upper(trim(p_code)),src.duration_minutes,'draft',src.exigencia,src.resultado_inmediato,src.shuffle_questions,src.shuffle_options,src.integrity,src.levels)
 returning id into dst;
 insert into public.qx_questions(exam_id,position,kind,prompt,options,correct,points,editor_mode)
 select dst,position,kind,prompt,options,correct,points,editor_mode from public.qx_questions where exam_id=src.id order by position;
 if to_regclass('public.qx_pedagogy') is not null then
  execute 'insert into public.qx_pedagogy(exam_id,dimensions,specifications) select $1,dimensions,specifications from public.qx_pedagogy where exam_id=$2' using dst,src.id;
 end if;
 return dst;
end $$;
revoke all on function public.qx_duplicate_exam(uuid,text,text) from public,anon,authenticated;
grant execute on function public.qx_duplicate_exam(uuid,text,text) to authenticated;

commit;
notify pgrst,'reload schema';
