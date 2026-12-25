-- 0195_learning_path_save_keeps_progress.sql
--
-- SAVING A LEARNING PATH NO LONGER ERASES WHAT ITS LEARNERS FINISHED.
--
-- replace_learning_path_curriculum deletes a path's modules and writes them
-- again. learning_path_step_progress hangs off the steps with ON DELETE
-- CASCADE, so every save, even of a typo in the title, took every learner on
-- that path back to nothing.
--
-- The function now sets the finished steps aside and puts them back on the
-- steps that hold the same resource, wherever they moved to. A step whose
-- resource was removed or changed is not finished: nobody has read the new one.
--
-- Same signature, checks and grants as 0123. No data is changed here, and
-- progress lost in earlier saves does not come back.

create or replace function public.replace_learning_path_curriculum(
  p_path_id uuid,
  p_modules jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m            jsonb;
  s            jsonb;
  v_module_id  uuid;
  m_idx        int := 0;
  s_idx        int := 0;
  v_done       jsonb;
begin
  -- Allow service_role (used by server actions via createServiceClient) or users with librarian+ role
  if auth.role() <> 'service_role' and not public.is_librarian() then
    raise exception 'not authorized';
  end if;

  -- What learners finished, by resource. A step has no lasting id of its own;
  -- nth tells two steps with the same resource apart.
  select jsonb_agg(jsonb_build_object(
           'user_id', p.user_id, 'completed_at', p.completed_at,
           'resource_type', k.resource_type, 'resource', k.resource, 'nth', k.nth))
    into v_done
    from (
      select st.id, st.resource_type, coalesce(st.resource_id::text, st.external_url) as resource,
             row_number() over (
               partition by st.resource_type, coalesce(st.resource_id::text, st.external_url)
               order by mo.position, st.position, st.id
             ) as nth
        from public.learning_path_steps st
        join public.learning_path_modules mo on mo.id = st.module_id
       where mo.path_id = p_path_id
    ) k
    join public.learning_path_step_progress p on p.step_id = k.id;

  delete from public.learning_path_modules where path_id = p_path_id;

  for m in select * from jsonb_array_elements(coalesce(p_modules, '[]'::jsonb))
  loop
    insert into public.learning_path_modules (path_id, title, title_km, description, description_km, position)
    values (
      p_path_id,
      m->>'title',
      nullif(m->>'title_km', ''),
      nullif(m->>'description', ''),
      nullif(m->>'description_km', ''),
      m_idx
    )
    returning id into v_module_id;

    s_idx := 0;
    for s in select * from jsonb_array_elements(coalesce(m->'steps', '[]'::jsonb))
    loop
      insert into public.learning_path_steps (
        module_id, resource_type, resource_id, resource_title, external_url,
        instruction, instruction_km, est_minutes, is_required, position
      )
      values (
        v_module_id,
        s->>'resource_type',
        case when (s->>'resource_id') is null or (s->>'resource_id') = '' then null else (s->>'resource_id')::uuid end,
        nullif(s->>'resource_title', ''),
        nullif(s->>'external_url', ''),
        nullif(s->>'instruction', ''),
        nullif(s->>'instruction_km', ''),
        case when (s->>'est_minutes') is null or (s->>'est_minutes') = '' then null else (s->>'est_minutes')::int end,
        coalesce((s->>'is_required')::boolean, true),
        s_idx
      );
      s_idx := s_idx + 1;
    end loop;

    m_idx := m_idx + 1;
  end loop;

  insert into public.learning_path_step_progress (user_id, step_id, completed_at)
  select d.user_id, k.id, d.completed_at
    from jsonb_to_recordset(coalesce(v_done, '[]'::jsonb))
           as d(user_id uuid, completed_at timestamptz, resource_type text, resource text, nth bigint)
    join (
      select st.id, st.resource_type, coalesce(st.resource_id::text, st.external_url) as resource,
             row_number() over (
               partition by st.resource_type, coalesce(st.resource_id::text, st.external_url)
               order by mo.position, st.position, st.id
             ) as nth
        from public.learning_path_steps st
        join public.learning_path_modules mo on mo.id = st.module_id
       where mo.path_id = p_path_id
    ) k using (resource_type, resource, nth);
end;
$$;

revoke all on function public.replace_learning_path_curriculum(uuid, jsonb) from public, anon;
grant execute on function public.replace_learning_path_curriculum(uuid, jsonb) to authenticated, service_role;
