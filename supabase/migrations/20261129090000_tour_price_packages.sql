-- Lets admins group a tour's price tiers into package types (e.g. "Standard",
-- "Premium"). Customers pick a package on the booking page and then choose
-- quantities from that package's tiers. Tiers with no package behave as before.

alter table public.tour_prices
  add column if not exists package text;
