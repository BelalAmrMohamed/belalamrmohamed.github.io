-- Visitor testimonials for the home page. Anyone may submit; a row is public
-- only after you set status = 'approved'. Safe to run more than once.
create table if not exists public.portfolio_testimonials (
  id uuid primary key default gen_random_uuid(),
  writer_name text not null check (char_length(btrim(writer_name)) between 2 and 80),
  testimony text not null check (char_length(btrim(testimony)) between 10 and 600),
  relationship text check (relationship is null or char_length(relationship) <= 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.portfolio_testimonials enable row level security;
revoke all on public.portfolio_testimonials from public, anon, authenticated;
grant select (id, writer_name, testimony, relationship, status, created_at) on public.portfolio_testimonials to anon;
grant select, delete on public.portfolio_testimonials to authenticated;
grant update (status) on public.portfolio_testimonials to authenticated;
grant insert (writer_name, testimony, relationship) on public.portfolio_testimonials to anon, authenticated;

drop policy if exists "Anyone can submit a pending testimonial" on public.portfolio_testimonials;
create policy "Anyone can submit a pending testimonial" on public.portfolio_testimonials
  for insert to anon, authenticated with check (status = 'pending');

drop policy if exists "Anyone can read approved testimonials" on public.portfolio_testimonials;
create policy "Anyone can read approved testimonials" on public.portfolio_testimonials
  for select to anon using (status = 'approved');

drop policy if exists "Signed-in visitors and admins can read testimonials" on public.portfolio_testimonials;
create policy "Signed-in visitors and admins can read testimonials" on public.portfolio_testimonials
  for select to authenticated using (status = 'approved' or (select private.is_portfolio_admin()));

drop policy if exists "Portfolio admins can update testimonials" on public.portfolio_testimonials;
create policy "Portfolio admins can update testimonials" on public.portfolio_testimonials
  for update to authenticated using ((select private.is_portfolio_admin()))
  with check ((select private.is_portfolio_admin()));

drop policy if exists "Portfolio admins can delete testimonials" on public.portfolio_testimonials;
create policy "Portfolio admins can delete testimonials" on public.portfolio_testimonials
  for delete to authenticated using ((select private.is_portfolio_admin()));

-- Spam backstop: stop accepting submissions while 200 are waiting for review.
create or replace function private.limit_pending_testimonials()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.portfolio_testimonials where status = 'pending') >= 200 then
    raise exception 'Too many testimonials are waiting for review';
  end if;
  return new;
end;
$$;
revoke all on function private.limit_pending_testimonials() from public, anon, authenticated;
drop trigger if exists portfolio_testimonials_limit on public.portfolio_testimonials;
create trigger portfolio_testimonials_limit before insert on public.portfolio_testimonials
  for each row execute function private.limit_pending_testimonials();
