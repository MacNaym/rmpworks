-- RMP Works B14 — PRIVATE GRANT DESIGN / UNAPPLIED SQL PROPOSAL
-- 2026-12-04. DO NOT RUN in production without separately approved DDL gate.
-- Reviewed extension to the historically applied B11 schema, never replay B11.
-- Assumes postgres-owned SECURITY DEFINER functions, service_role-only EXECUTE.
-- Apply only after fresh verified backup and confirmation of B11 function signatures.
BEGIN;

CREATE TABLE public.creator_download_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 lead_id uuid NOT NULL UNIQUE
  REFERENCES public.creator_public_lead_inbox(id) ON DELETE CASCADE,
 token_digest text NOT NULL UNIQUE
  CHECK (token_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes'),
 redeemed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT creator_grant_expiry_valid CHECK (expires_at > created_at)
);
CREATE INDEX creator_download_grants_expiry_idx
 ON public.creator_download_grants(expires_at)
 WHERE redeemed_at IS NULL;
ALTER TABLE public.creator_download_grants ENABLE ROW LEVEL SECURITY;
-- No anon/auth policy. All entrypoints use restricted SECURITY DEFINER RPCs.
REVOKE ALL ON TABLE public.creator_download_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.creator_download_grants TO service_role;

-- Atomically verify the email and create exactly one download grant.
-- The HTTP handler hashes the raw one-time email token AND generates a separate
-- random 32-byte download capability; the server only passes SHA-256 digests.
-- An error during INSERT rolls back verification, so no verified-without-grant state.
CREATE FUNCTION public.creator_verify_email_and_create_grant(
 p_email_digest text,
 p_grant_digest text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE v_lead_id uuid;
BEGIN
 IF p_email_digest IS NULL OR p_email_digest !~ '^[a-f0-9]{64}$' OR
    p_grant_digest IS NULL OR p_grant_digest !~ '^[a-f0-9]{64}$' OR
    p_email_digest = p_grant_digest THEN RETURN false; END IF;
 UPDATE public.creator_public_lead_inbox li
 SET status='verified',verified_at=now(),
     verification_token_digest=NULL,verification_expires_at=NULL,updated_at=now()
 WHERE li.verification_token_digest=p_email_digest
   AND li.verification_expires_at>now()
   AND li.status='pending_verification'
   AND EXISTS (
      SELECT 1 FROM public.creator_accounts a
      JOIN public.creator_site_snapshots s ON s.creator_account_id=a.id
      JOIN public.creator_lead_magnets m ON m.creator_account_id=a.id
      WHERE a.id=li.creator_account_id
        AND a.status='active'
        AND s.published IS TRUE AND s.published_at IS NOT NULL
        AND m.id=li.magnet_id AND m.status='approved'
   )
 RETURNING li.id INTO v_lead_id;
 IF v_lead_id IS NULL THEN RETURN false; END IF;
 INSERT INTO public.creator_download_grants(lead_id,token_digest)
 VALUES (v_lead_id,p_grant_digest);
 RETURN true;
END;
$fn$;
REVOKE ALL ON FUNCTION public.creator_verify_email_and_create_grant(text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_verify_email_and_create_grant(text,text)
 TO service_role;

-- One-time redemption: a successful RPC immediately consumes the grant and
-- returns only the approved resource owned by this verified lead's tenant.
-- No caller-supplied creator/magnet IDs; binding comes from database relations.
CREATE FUNCTION public.creator_redeem_download_grant(p_grant_digest text)
RETURNS TABLE(
 creator_account_id uuid,
 magnet_id uuid,
 creator_name text,
 format text,
 title text,
 subtitle text,
 content text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF p_grant_digest IS NULL OR p_grant_digest !~ '^[a-f0-9]{64}$'
 THEN RETURN; END IF;
 RETURN QUERY
 WITH redeemed AS (
   UPDATE public.creator_download_grants g
   SET redeemed_at=now()
   WHERE g.token_digest=p_grant_digest
     AND g.redeemed_at IS NULL
     AND g.expires_at>now()
     AND EXISTS (
       SELECT 1 FROM public.creator_public_lead_inbox li
       JOIN public.creator_accounts a ON a.id=li.creator_account_id
       JOIN public.creator_site_snapshots s ON s.creator_account_id=a.id
       JOIN public.creator_lead_magnets m ON m.id=li.magnet_id
        AND m.creator_account_id=a.id
       WHERE li.id=g.lead_id
         AND li.status IN ('verified','processed')
         AND li.verified_at IS NOT NULL
         AND a.status='active'
         AND s.published IS TRUE AND s.published_at IS NOT NULL
         AND m.status='approved'
     )
   RETURNING g.lead_id
 )
 SELECT li.creator_account_id,li.magnet_id,s.display_name,
        m.format,m.title,m.subtitle,m.content
 FROM redeemed r
 JOIN public.creator_public_lead_inbox li ON li.id=r.lead_id
 JOIN public.creator_accounts a ON a.id=li.creator_account_id
 JOIN public.creator_site_snapshots s ON s.creator_account_id=a.id
 JOIN public.creator_lead_magnets m ON m.id=li.magnet_id
  AND m.creator_account_id=a.id
 WHERE li.status IN ('verified','processed')
   AND li.verified_at IS NOT NULL
   AND a.status='active'
   AND s.published IS TRUE AND s.published_at IS NOT NULL
   AND m.status='approved';
END;
$fn$;
REVOKE ALL ON FUNCTION public.creator_redeem_download_grant(text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.creator_redeem_download_grant(text)
 TO service_role;

COMMIT;

-- Verification procedure AFTER explicit approval (never auto-run):
-- SELECT relrowsecurity FROM pg_class WHERE oid='public.creator_download_grants'::regclass;
-- SELECT has_table_privilege('anon','public.creator_download_grants','SELECT');
-- SELECT has_function_privilege('anon','public.creator_verify_email_and_create_grant(text,text)','EXECUTE');
-- SELECT has_function_privilege('anon','public.creator_redeem_download_grant(text)','EXECUTE');
-- Assert: RLS true, all anon privileges false, and no existing B11 RPC was replaced.
-- Independently test concurrent redemption and publication revocation on disposable DB.
