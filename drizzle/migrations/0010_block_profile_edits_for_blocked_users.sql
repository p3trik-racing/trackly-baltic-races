ALTER POLICY "Users can update own profile" ON public.profiles
  USING (auth.uid() = id AND NOT public.is_blocked(auth.uid()))
  WITH CHECK (auth.uid() = id AND NOT public.is_blocked(auth.uid()));