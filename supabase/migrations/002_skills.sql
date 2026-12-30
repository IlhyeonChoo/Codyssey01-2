begin;

-- NULL is unanswered, while an empty array is a deliberate answer.
create function public.valid_skill_names(names text[]) returns boolean
language sql immutable strict set search_path = '' as $$
  select coalesce(array_ndims(names), 1) = 1 and not exists (
    select from unnest(names) as skill where skill is null or skill !~ '[^[:space:]]'
  )
$$;

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  owned_skills text[] check (public.valid_skill_names(owned_skills))
);

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
create policy own_profile on public.profiles for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false');

commit;
