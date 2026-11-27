# Priority alerts and automated calls

High and critical complaints create in-app notifications and durable voice jobs for eligible administrators and the responsible department. Calls speak the reported priority, issue and location, then ask the recipient to inspect promptly and update CampusFix. Report text is XML-escaped before becoming speech. No recording is enabled.

Calls need a configured Supabase database and a real Twilio Programmable Voice account. Without configuration, the portal retains jobs as **blocked** and explains why. It does not simulate a successful call. Unit tests use a mocked HTTP transport and never dial a number.

## Configure the service

1. Apply the numbered SQL files in `supabase/migrations/` in order using the database setup instructions in the main README. Do not run the legacy `supabase/schema.sql`. The notification/outbox trigger and `claim_call_jobs` function are required.
2. In the deployment environment, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, and `APP_URL`. Keep the authentication token server-only. The caller number and staff/admin numbers must use international E.164 format, for example `+91` followed by the Indian number.
3. Set `APP_URL` to the exact public HTTPS origin, such as `https://campusfix.example.edu`. Do not include a path or custom port. A localhost address cannot receive provider callbacks. Restart the server after changing environment variables.
4. Check Twilio account balance, caller-number capability and geographic permissions for the intended destinations. Trial accounts can have destination restrictions; review the account's current configuration.
5. Add staff to the correct department with their real phone numbers and enable their call alerts. Administrators also need their own phone number and call alerts enabled. An email address alone cannot receive a phone call.
6. Set a random `CRON_SECRET` of at least 32 characters and configure a scheduler to send `POST /api/jobs/dispatch` every minute with the header `Authorization: Bearer <CRON_SECRET>`. Use a scheduler's secret store for the header. The endpoint accepts POST, so a scheduler limited to GET needs an adapter. No scheduler is provisioned by this repository.
7. Use the admin **Dispatch calls** action to process pending work on demand. Creating or updating an urgent complaint also requests immediate processing after the HTTP response. The scheduler recovers pending work if that request is interrupted.

The dispatch response reports `configured`, `claimed`, `submitted`, `blocked`, `uncertain`, `failed`, `retrying`, and `reason`. A zero `claimed` value can mean the queue is empty, a recipient is in cooldown, or jobs are waiting until their next attempt.

## Call lifecycle

The database claims jobs atomically and permits one pending call per recipient in a ten-minute cooldown window. It rechecks complaint resolution, account activity, departmental eligibility and call-alert preference. Concurrent web requests cannot own the same job. Repeated complaints still appear in the portal while their phone alerts wait for the recipient cooldown.

The app sends an inline TwiML speech document to [Twilio's Calls API](https://www.twilio.com/docs/voice/api/call-resource). Each request includes its own status callback URL and requests initiated, ringing, answered and completed events. No separate TwiML hosting service is needed. Speech uses the `Polly.Aditi` voice with `en-IN`; see [Twilio Say](https://www.twilio.com/docs/voice/twiml/say).

| Portal state | Meaning |
| --- | --- |
| queued | Waiting for a worker, cooldown or safe retry. |
| blocked | Missing configuration, phone number or provider authorization. |
| dispatching | A worker owns the job and is contacting the provider. |
| initiated | The provider accepted the call request or started dialing. |
| ringing | The destination is ringing. |
| in-progress | A connection was answered. |
| completed | An answered connection ended. |
| busy / no-answer / failed / canceled | The provider reported that outcome. |
| uncertain | The request outcome is unknown; inspect provider logs. |

A connected or completed call can reach voicemail or an automated system. It does **not** prove the staff member heard the message, acknowledged the complaint, or fixed it. Complaint status changes only through the portal's authorized workflow. See [Twilio call status semantics](https://www.twilio.com/docs/voice/api/call-resource#call-status-values).

Explicit HTTP 429 rejections retry with backoff, capped at three provider attempts per job. Authorization rejections remain blocked with a cooldown and the same attempt cap. Network timeouts, server errors and malformed success responses become **uncertain**, since the provider could already have accepted the request. They never automatically retry. Jobs left dispatching after a worker interruption also expire to uncertain. Busy/no-answer/completed calls are not repeatedly redialed.

For an uncertain job, inspect Twilio's call logs and use the portal to coordinate the response. A signed later callback can recover its known provider state. Do not reset uncertain rows to queued without first confirming whether a call was created; that can dial someone twice.

## Callback security and deployment

Twilio posts form data to `https://<APP_URL-host>/api/calls/status?job=<job UUID>`. The route validates `X-Twilio-Signature` using HMAC-SHA1 over the configured exact public URL and all sorted form fields, following [Twilio's request-signature specification](https://www.twilio.com/docs/usage/security#validating-requests). The app also checks the account SID, source number, destination number and provider call SID against the stored job.

Do not rewrite the callback path, add query parameters, or redirect between hostnames. Keep `APP_URL` consistent with the externally requested URL behind a reverse proxy. The route uses the configured URL rather than trusting forwarded-host headers. Duplicate or out-of-order progress events cannot move a call backward, and terminal statuses stay terminal. The route never marks a complaint resolved or acknowledged.

## Priority policy

The server computes priority; student-submitted priority values cannot override it. The deterministic rules run without an AI provider and return the reason displayed on the complaint.

| Report | Priority | Department |
| --- | --- | --- |
| Insects/contamination in mess food | Critical | Mess & Food Safety |
| Fire or gas leak | Critical | Campus Security |
| Exposed live wires, electrical shock or sparking | Critical | Electrical Maintenance |
| No water or unsafe water | High | Civil Maintenance |
| Loss of power or lighting at night | High | Electrical Maintenance |
| Internet disruption during daytime, exams or shared academic activity | High | IT Support |
| Daytime electrical maintenance or ordinary night connectivity issue | Medium | Respective department |
| Routine service, sanitation or unclassified report | Medium | Respective department or General Administration |
| Cosmetic paint/scratch repair | Low | Civil Maintenance |

Daytime is 06:00–17:59 in Asia/Kolkata. An explicit report of nighttime power failure or daytime internet failure also informs the classification. The rules recognize common English, Hindi and Hinglish wording, but cannot understand every phrasing; administrators should review the computed category and reason when routing a complaint.
