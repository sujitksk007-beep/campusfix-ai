BEGIN;

CREATE OR REPLACE FUNCTION app.admin_issue_password_reset(
  p_username text,
  p_token_hash text,
  p_ttl_seconds integer
) RETURNS TABLE(reset_request_id uuid, expires_at timestamptz, username text, full_name text, role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor_id uuid;
  target_id uuid;
  request_id uuid;
  expiry timestamptz;
BEGIN
  actor_id := private.current_user_id();
  IF actor_id IS NULL OR private.current_role() <> 'admin' THEN
    RAISE EXCEPTION 'Administrator permission required' USING ERRCODE='42501';
  END IF;
  IF p_username IS NULL OR length(p_username)>64 OR p_username !~ '^[a-z0-9][a-z0-9._@-]{2,63}$'
    OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$'
    OR p_ttl_seconds NOT BETWEEN 60 AND 900 THEN
    RAISE EXCEPTION 'Invalid password reset request' USING ERRCODE='22023';
  END IF;

  SELECT p.id INTO target_id
    FROM app.profiles p
    WHERE p.username=lower(p_username)
      AND p.account_status='ACTIVE'
      AND p.role IN ('student','staff')
    FOR UPDATE;
  IF target_id IS NULL THEN
    RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(target_id::text,6611));

  UPDATE app.password_reset_tokens
    SET consumed_at=coalesce(consumed_at,now())
    WHERE user_id=target_id AND consumed_at IS NULL;
  UPDATE app.password_reset_requests
    SET status='revoked',reviewed_by=actor_id,reviewed_at=now()
    WHERE user_id=target_id AND status IN ('pending','approved');

  INSERT INTO app.password_reset_requests(user_id,status)
    VALUES(target_id,'pending') RETURNING id INTO request_id;
  expiry := app.issue_password_reset(request_id,p_token_hash,p_ttl_seconds);

  INSERT INTO app.account_audit(actor_id,action,target,details)
    SELECT actor_id,'admin_initiated_password_reset',p.username,
      jsonb_build_object('request_id',request_id,'target_role',p.role,'expires_at',expiry)
    FROM app.profiles p WHERE p.id=target_id;

  RETURN QUERY SELECT request_id,expiry,p.username,p.full_name,p.role
    FROM app.profiles p WHERE p.id=target_id;
END $$;

REVOKE ALL ON FUNCTION app.admin_issue_password_reset(text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.admin_issue_password_reset(text,text,integer) TO campusfix_app;

COMMIT;
