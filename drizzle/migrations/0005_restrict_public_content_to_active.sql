DROP POLICY IF EXISTS "anyone can read depoimentos" ON public.depoimentos;
CREATE POLICY "public can read active depoimentos" ON public.depoimentos FOR SELECT TO anon, authenticated USING (ativo IS TRUE);
DROP POLICY IF EXISTS "anyone can read home_content" ON public.home_content;
CREATE POLICY "public can read active home_content" ON public.home_content FOR SELECT TO anon, authenticated USING (ativo IS TRUE);
DROP POLICY IF EXISTS "anyone can read pacotes" ON public.pacotes;
CREATE POLICY "public can read active pacotes" ON public.pacotes FOR SELECT TO anon, authenticated USING (ativo IS TRUE);
DROP POLICY IF EXISTS "anyone can read tours" ON public.tours;
CREATE POLICY "public can read active tours" ON public.tours FOR SELECT TO anon, authenticated USING (ativo IS TRUE);