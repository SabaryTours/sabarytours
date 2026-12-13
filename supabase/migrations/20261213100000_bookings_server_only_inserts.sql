-- Bookings may only be created by the server.
--
-- The "Users can create bookings." policy let anyone holding the public anon
-- key (it ships in the site's JavaScript) insert rows into bookings, as long
-- as user_id was null or their own. Nothing else was checked, so a fake
-- booking marked paid/confirmed could be written straight into the admin.
--
-- The site never inserts bookings from the browser: /api/bookings, the
-- Paystack webhook/verify routes and admin walk-ins all use the service role,
-- which bypasses RLS. Removing the policy changes nothing for real bookings.

drop policy if exists "Users can create bookings." on public.bookings;
