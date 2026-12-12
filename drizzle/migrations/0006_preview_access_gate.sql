ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preview_access boolean NOT NULL DEFAULT false;
UPDATE public.profiles SET preview_access = true;

CREATE OR REPLACE FUNCTION public.preview_lock_active() RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ select true $$;

CREATE OR REPLACE FUNCTION public.require_preview_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.preview_lock_active() AND auth.uid() IS NOT NULL
     AND NOT coalesce((SELECT preview_access FROM public.profiles WHERE id = auth.uid()), false)
     AND NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'PREVIEW_ACCESS_REQUIRED';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS slot_bookings_require_preview ON public.slot_bookings;
CREATE TRIGGER slot_bookings_require_preview BEFORE INSERT ON public.slot_bookings FOR EACH ROW EXECUTE FUNCTION public.require_preview_access();
DROP TRIGGER IF EXISTS race_tickets_require_preview ON public.race_tickets;
CREATE TRIGGER race_tickets_require_preview BEFORE INSERT ON public.race_tickets FOR EACH ROW EXECUTE FUNCTION public.require_preview_access();

CREATE OR REPLACE FUNCTION public.protect_profile_flags()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN
    NEW.is_organiser := OLD.is_organiser;
    NEW.blocked := OLD.blocked;
    NEW.blocked_reason := OLD.blocked_reason;
    NEW.stripe_account_id := OLD.stripe_account_id;
    NEW.stripe_charges_enabled := OLD.stripe_charges_enabled;
    NEW.stripe_payouts_enabled := OLD.stripe_payouts_enabled;
    NEW.stripe_details_submitted := OLD.stripe_details_submitted;
    NEW.preview_access := OLD.preview_access;
  END IF;
  RETURN NEW;
END $function$;