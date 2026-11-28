CREATE OR REPLACE FUNCTION public.lock_event_price_after_bookings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.price IS DISTINCT FROM OLD.price OR NEW.deposit IS DISTINCT FROM OLD.deposit)
    AND auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.bookings
      WHERE event_id = OLD.id
        AND (
          status = 'confirmed'
          OR (status <> 'cancelled' AND created_at > now() - interval '30 minutes')
        )
    )
  THEN
    RAISE EXCEPTION 'PRICE_LOCKED: This event already has bookings, so the price cannot be changed.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER lock_event_price_after_bookings
BEFORE UPDATE OF price, deposit ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.lock_event_price_after_bookings();