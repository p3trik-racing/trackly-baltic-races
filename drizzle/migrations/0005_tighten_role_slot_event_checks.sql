CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT coalesce(
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    AND (
      (auth.uid() IS NOT NULL AND _user_id = auth.uid())
      OR coalesce(auth.role(),'') = 'service_role'
      OR (auth.uid() IS NULL AND coalesce(auth.role(),'') NOT IN ('anon','authenticated'))
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
    ), false)
$$;

CREATE OR REPLACE FUNCTION public.slot_spots_taken(_slot_id uuid)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select coalesce(sum(b.spots),0)::int
  from public.slot_bookings b
  join public.venue_slots s on s.id = b.slot_id
  join public.venues v on v.id = s.venue_id
  where b.slot_id=_slot_id and b.status <> 'cancelled'
    and (v.status = 'live' or public.can_manage_venue(v.id))
$$;

ALTER POLICY "Live events viewable by everyone" ON public.events
  USING ((status = 'live'::event_status) OR (organiser_id = auth.uid() AND public.has_role(auth.uid(), 'organiser'::app_role)));