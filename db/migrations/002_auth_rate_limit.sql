CREATE OR REPLACE FUNCTION app.allow_login_attempt(p_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
  IF p_key !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  DELETE FROM app.auth_attempts WHERE window_start<now()-interval '1 day';
  INSERT INTO app.auth_attempts(key,window_start,attempts) VALUES(p_key,now(),1)
  ON CONFLICT(key) DO UPDATE SET
    attempts=CASE WHEN app.auth_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE app.auth_attempts.attempts+1 END,
    window_start=CASE WHEN app.auth_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE app.auth_attempts.window_start END
  RETURNING attempts INTO n;
  RETURN n<=10;
END $$;
REVOKE ALL ON FUNCTION app.allow_login_attempt(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.allow_login_attempt(text) TO campusfix_app;
