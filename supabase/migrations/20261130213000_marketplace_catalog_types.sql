-- Catalog classifications are extensible without PostgreSQL enum migrations.
-- Existing catalogs remain general; item membership and display behavior are unchanged.
ALTER TABLE public.marketplace_catalogs
  ADD COLUMN IF NOT EXISTS catalog_type text NOT NULL DEFAULT 'general';

ALTER TABLE public.marketplace_catalogs
  DROP CONSTRAINT IF EXISTS marketplace_catalogs_catalog_type_check;

ALTER TABLE public.marketplace_catalogs
  ADD CONSTRAINT marketplace_catalogs_catalog_type_check
  CHECK (catalog_type IN ('general', 'ripperdoc', 'restaurant'));

-- Only the authenticated campaign GM may change a catalog classification.
CREATE OR REPLACE FUNCTION public.marketplace_set_catalog_type(
  p_campaign_id uuid, p_catalog_id uuid, p_catalog_type text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_catalog_type IS NULL OR p_catalog_type NOT IN ('general','ripperdoc','restaurant') THEN
    RAISE EXCEPTION 'Invalid catalog type';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.campaigns c
    WHERE c.id = p_campaign_id AND c.gm_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Not authorized for this campaign';
  END IF;
  UPDATE public.marketplace_catalogs
  SET catalog_type = p_catalog_type
  WHERE id = p_catalog_id AND campaign_id = p_campaign_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Catalog not found'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.marketplace_set_catalog_type(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.marketplace_set_catalog_type(uuid,uuid,text) TO authenticated;
