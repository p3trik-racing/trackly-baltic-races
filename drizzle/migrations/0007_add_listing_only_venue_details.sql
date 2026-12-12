ALTER TABLE public.venues
  ADD COLUMN booking_url text,
  ADD COLUMN price_note text,
  ADD COLUMN gallery_urls text[] NOT NULL DEFAULT '{}',
  ADD COLUMN coming_soon boolean NOT NULL DEFAULT false;