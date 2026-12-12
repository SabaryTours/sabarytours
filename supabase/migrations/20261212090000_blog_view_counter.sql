-- Blog view counter used by /api/blog/[slug]/view.
--
-- Production has had this function since September 2026, but its SQL was never
-- committed (the repo ignored *.sql files back then). This records the live
-- definition (checked 2026-12-12) and only creates it where it is missing, such
-- as a fresh database. It never replaces the live one. Safe to run more than once.

alter table public.posts
  add column if not exists view_count integer not null default 0;

do $$
begin
  if to_regprocedure('public.increment_published_post_view(text)') is null then
    -- Atomic increment; returns the new count, or NULL when no published post
    -- has that slug.
    execute $fn$
      create function public.increment_published_post_view(post_slug text)
      returns bigint
      language plpgsql
      security definer
      set search_path to 'public'
      as $body$
      declare
        updated_count bigint;
      begin
        update public.posts
        set view_count = coalesce(view_count, 0) + 1
        where slug = post_slug
          and status = 'published'
        returning view_count into updated_count;

        return updated_count;
      end;
      $body$
    $fn$;
  end if;
end $$;
