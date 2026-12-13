-- "What's Happening Now" entries had no dates, so they stayed on the homepage
-- until someone edited them. An optional last day lets an entry take itself
-- off the site once it is over. Existing entries are unaffected (null).

alter table public.now_happenings
  add column if not exists ends_on date;
