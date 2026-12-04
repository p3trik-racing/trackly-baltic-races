CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    AND (_user_id = auth.uid() OR coalesce(auth.role(),'') = 'service_role' OR auth.uid() IS NULL AND current_user NOT IN ('anon','authenticated')
         OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'))
$$;

CREATE OR REPLACE FUNCTION public.is_blocked(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT CASE WHEN _user_id = auth.uid() OR coalesce(auth.role(),'') = 'service_role' OR public.has_role(auth.uid(),'admin')
    THEN COALESCE((SELECT blocked FROM public.profiles WHERE id = _user_id), false) ELSE false END
$$;
REVOKE EXECUTE ON FUNCTION public.is_blocked(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.are_friends(_a uuid, _b uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select (auth.uid() in (_a,_b) or coalesce(auth.role(),'')='service_role')
    and exists(select 1 from public.friendships where status='accepted' and least(requester_id,addressee_id)=least(_a,_b) and greatest(requester_id,addressee_id)=greatest(_a,_b))
$$;
REVOKE EXECUTE ON FUNCTION public.are_friends(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.are_friends(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_event_seller_name(_event_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(NULLIF(d.legal_name,''), NULLIF(e.organiser_name,''), NULLIF(p.full_name,''))
  FROM public.events e
  LEFT JOIN public.organiser_tax_details d ON d.user_id = e.organiser_id
  LEFT JOIN public.profiles p ON p.id = e.organiser_id
  WHERE e.id = _event_id
    AND (e.status IN ('live','past') OR coalesce(auth.role(),'')='service_role' OR public.can_manage_event(e.id)
         OR EXISTS (SELECT 1 FROM public.bookings b WHERE b.event_id = e.id AND b.user_id = auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.get_event_seller_name(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_event_seller_name(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_venue_seller_name(_venue_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT COALESCE(NULLIF(d.legal_name,''), NULLIF(p.full_name,''), v.name)
  FROM public.venues v
  LEFT JOIN public.organiser_tax_details d ON d.user_id = v.owner_id
  LEFT JOIN public.profiles p ON p.id = v.owner_id
  WHERE v.id = _venue_id
    AND (v.status = 'live' OR coalesce(auth.role(),'')='service_role' OR public.can_manage_venue(v.id))
$$;
REVOKE EXECUTE ON FUNCTION public.get_venue_seller_name(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_venue_seller_name(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Owner reads own tax details" ON public.organiser_tax_details;
DROP POLICY IF EXISTS "Owner inserts own tax details" ON public.organiser_tax_details;
DROP POLICY IF EXISTS "Owner updates own tax details" ON public.organiser_tax_details;
CREATE POLICY "Owner reads own tax details" ON public.organiser_tax_details FOR SELECT TO authenticated
  USING ((user_id = auth.uid() AND (public.has_role(auth.uid(),'organiser') OR public.has_role(auth.uid(),'admin'))) OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Owner inserts own tax details" ON public.organiser_tax_details FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND (public.has_role(auth.uid(),'organiser') OR public.has_role(auth.uid(),'admin')));
CREATE POLICY "Owner updates own tax details" ON public.organiser_tax_details FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND (public.has_role(auth.uid(),'organiser') OR public.has_role(auth.uid(),'admin')))
  WITH CHECK (user_id = auth.uid() AND (public.has_role(auth.uid(),'organiser') OR public.has_role(auth.uid(),'admin')));