# Campus Fix — Owner final setup (Roman Hinglish)

24 October 2026. Abhi status **NOT READY** hai. Code dobara banana zaroori nahi hai. Supabase hi active Auth provider rahega. 152 tests aur build pass hain, lekin real email, room, Staff aur phone tests abhi pending hain.

## Sabse pehle: ye 4 cheezein owner se chahiye

- [ ] Hosting: aapka Netlify account/site confirm ho aur public HTTPS preview publish karne ki explicit approval mile. Abhi koi verified preview URL nahi hai.
- [ ] Email: approved sender address aur provider, ya NIT-approved SMTP relay. Password/API key chat mein mat bhejna.
- [ ] Rooms: Aryabhatta room 327 ka actual floor, floor numbering Ground–7 ya 1–8, aur block confirm karna hai. Room number se floor guess nahi hoga.
- [ ] Staff: authorized tester ka naam, email, department aur allowed hostel chahiye. Staff ka password woh khud set karega.

Neeche `PREVIEW_ORIGIN` ek placeholder hai: iska matlab deployment ke baad mila actual `https://...netlify.app` origin, bina trailing slash. Is text ko as-is settings mein paste mat karna. Koi deployment URL invent nahi kiya gaya hai.

## 1. Free HTTPS hosting taiyar karo

**Kahan:** [Netlify dashboard](https://app.netlify.com/). Apne account/team mein Free plan select karo. Card, paid trial, paid add-on ya billing enable mat karo. Agar screen payment maange, wahi rukna.

Project ka existing `netlify.toml` Next.js server build ke liye hai: Node 22, build `npm run build`, publish `.next`. Static HTML folder drag-and-drop se is app ke API routes/Auth nahi chalenge. Netlify ka Next.js adapter use hona chahiye. App directory `campusfix-ai` hai; agar repository isi directory se start hoti hai to base directory blank, aur agar parent starter folder repository root hai to base directory `campusfix-ai` hogi. Existing Git remote/link abhi confirmed nahi hai.

**Approval boundary:** account/plan aur settings prepare kar sakte hain. Repository import ka final Deploy button ya CLI deploy public site bana sakta hai; explicit approval se pehle woh step mat karna. Git auto-deploy ko bhi approval se pehle start mat karna. Site accessible hone ka matlab pilot invite karne ki approval nahi hai.

Netlify → Project configuration → Environment variables mein ye values set karo. Runtime Functions aur build dono ko required variables milne chahiye; sirf `netlify.toml` mein variable likhna Functions ke liye sufficient nahi hai.

| Variable | Value kahan se milegi | Private? |
| --- | --- | --- |
| `NEXT_PUBLIC_AUTH_PROVIDER` | `supabase` | Nahi |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing project: `https://loyufosfiojqvqtdxudn.supabase.co` | Public project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Existing local configuration ya Supabase Project Settings → API Keys → legacy anon key | Browser-compatible key; service-role key yahan bilkul nahi |
| `SUPABASE_SERVICE_ROLE_KEY` | Existing project's server service-role key, private settings se | **Secret, server-only** |
| `APP_URL` | Actual approved `PREVIEW_ORIGIN` | Public origin, localhost nahi |
| `AUTH_EMAIL_DELIVERY_READY` | Pehle `false`; step 3 delivery validation ke baad `true` | Server configuration |
| `NODE_VERSION` | `22` | Nahi |

`.env.local`, `.safety`, test exports ya SMTP passwords repository mein upload mat karo. Existing credentials ko regenerate karne ki zaroorat nahi hai. SMTP secret Supabase dashboard mein jayega, `NEXT_PUBLIC_*` mein nahi. Optional scheduler use nahi ho raha to `CRON_SECRET` add karna required nahi hai. Twilio/Clerk/paid AI setup nahi karna.

Approval ke baad actual deploy build log mein Next.js adapter, server functions aur successful build check karo. Phir HTTPS `/login`, `/signup`, authenticated dashboard, API calls aur private photo access check honge. `APP_URL` exact opened origin se match karna chahiye; mismatched origin requests reject ho sakti hain. Variables badalne ke baad redeploy lag sakta hai.

**Kaam hua kaise pata chalega:** browser HTTPS URL khole; server API response aaye; authorized login ke baad refresh/logout chale. Sirf homepage load ko PASS mat likhna. Actual hosting deployment abhi BLOCKED hai.

Netlify Free ka published plan no-card hai; current credit plan 300 credits/month hard cap aur no auto-recharge rakhta hai. Limit hit hone par site pause ho sakti hai. Account ka actual plan dashboard mein verify karna. [No-card source](https://www.netlify.com/blog/introducing-netlify-free-plan/), [current limits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [Next.js server support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/), [runtime environment variables](https://docs.netlify.com/build/functions/environment-variables/).

## 2. Supabase callback URLs set karo

**Kahan:** [Existing Supabase project](https://supabase.com/dashboard/project/loyufosfiojqvqtdxudn) → Authentication → URL Configuration.

Approved HTTPS site milne ke baad:

- Site URL = actual `PREVIEW_ORIGIN`.
- Redirect URLs mein exact `PREVIEW_ORIGIN/auth/callback` aur `PREVIEW_ORIGIN/auth/callback?flow=recovery` add karo. Registration pehla URL use karta hai; password-reset ka PKCE flow doosra URL use karta hai. Dono mein placeholder ko actual approved HTTPS origin se replace karo.
- `/auth/email-session` app ka internal fragment handler hai; `/auth/setup-password` first-password screen aur `/auth/recovery` recovery screen hai. Inhe signup email ka direct unauthenticated destination mat banana.
- Local development agar use ho raha hai to uska explicit existing callback preserve karo. Broad wildcard origins mat add karo.

Secret: callback URL secret nahi, lekin email ke token/code/full link secret hain. Link screenshots ya chat mein share mat karo. Confirmation setting tabhi change hogi jab approved sender delivery test pass karega. Admin ka existing session open rakho; users/roles reset mat karo.

**Check:** email link click ke baad approved HTTPS origin hi khule, verified session bane, first-time student `/auth/setup-password` par aaye. Wrong origin, expired link aur already-used link ke results bhi record karo.

## 3. Authorized free sender aur email delivery

**Pehla choice:** NIT IT team ka explicitly approved SMTP relay. Unse host, TLS port, sender address, username/password aur usage limit privately lo. College inbox hona institution ke naam par app emails send karne ki permission nahi hoti.

**Alternative:** [SMTP2GO](https://www.smtp2go.com/) Free, agar aapke paas provider-accepted work/owned-domain account aur authorized sender hai. Free limit 1,000/month, 200/day; verified sender domain na ho to 25/hour cap bhi hai. Signup requirements aur sender policy ko bypass mat karo. Free personal email ko accepted maan kar setup promise nahi kiya gaya hai. [Quick start](https://support.smtp2go.com/hc/en-gb/articles/12747932085145-Quick-Start-Guide), [free plan](https://support.smtp2go.com/hc/en-gb/articles/223087947-Free-Plan), [hourly limit](https://www.smtp2go.com/blog/know-your-sending-limits/).

1. Owner khud legitimate Free account banaye aur provider verification complete kare. Card/paid upgrade mat lo.
2. SMTP2GO → Sending → Verified Senders mein approved sender verify karo. Domain option sirf tab jab aap us domain ke DNS control ke authorized ho. Single sender option provider allow kare to inbox verification complete karo. `nitp.ac.in` DNS ownership pretend mat karo.
3. Sending → SMTP Users mein SMTP credential lo/create karo. Ye normal mailbox password se alag ho sakta hai. SMTP host `mail.smtp2go.com`, TLS port `587` documented option hai; provider instructions follow karo. [SMTP settings](https://support.smtp2go.com/hc/en-gb/articles/223087627-SMTP-Settings?preview=true).
4. Provider ke documented test/client se authorized college mailbox ko diagnostic email bhejo. Inbox/spam aur provider delivery log verify karo. Sirf “accepted/queued” ko inbox arrival mat mano. Agar tool mein test button nahi hai, uska existence assume mat karo; configured client se test karwayenge.
5. Delivery confirmed hone ke baad Supabase → Authentication → Email/SMTP settings mein Custom SMTP enable karke exact sender, host, port, SMTP username/password privately enter karo. Sender name `Campus Fix` ho sakta hai; address wahi verified approved address hoga.
6. Authentication → Sign In / Providers → Email mein Confirm email ON karo. Existing Admin identities unchanged rahengi; Admin access retest karo.
7. Email Templates mein Magic Link aur Reset Password links inspect karo. Existing callback token-hash support karta hai. Cross-device email opening ke liye Magic Link button ka target actual `PREVIEW_ORIGIN/auth/callback?token_hash={{ .TokenHash }}&type=email` aur Reset Password ka `PREVIEW_ORIGIN/auth/callback?token_hash={{ .TokenHash }}&type=recovery` rakh sakte hain. `PREVIEW_ORIGIN` ko actual URL se replace karo; template variable `{{ .TokenHash }}` as-is rahega. Signup confirmation template use ho to `type=email` supported hai. Ye configuration actual delivery/callback test ke bina verified nahi hai.
8. Pilot environment mein `AUTH_EMAIL_DELIVERY_READY=true` tabhi karo jab sender delivery aur above configuration validate ho. Required redeploy ke baad real signup test karo. Fail ho to flag false karke issue diagnose karo; verification bypass nahi hoga.

Default Supabase SMTP general student delivery ke liye sufficient nahi: non-team recipients restricted hain. [Official SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp). Agar legitimate sender available nahi hai, status **BLOCKED** hi rahega. Brevo Free 300/day ek alternative hai, par authorized sender/domain requirements wahan bhi apply hoti hain; [plan limits](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans), [domain setup](https://help.brevo.com/hc/en-us/articles/35852083084178-Domain-setup-for-better-email-deliverability).

## 4. Real student verification test

**Kahan:** approved preview `/signup`, phir authorized mailbox inbox. Pehle authorized mailbox `sujitk.dd22.ec@nitp.ac.in` diya gaya tha. Agar account already password setup complete kar chuka hai, use delete/reset karke first-time result create mat karo; fresh first-time test ke liye another authorized student nominate karna hoga.

- [ ] Official email enter karke verification link request karo. OTP manually type nahi karna.
- [ ] Inbox mein actual mail aaya, time record karo; full token/link report mein mat rakho.
- [ ] Link open karke password setup screen verify karo. Student apna 12–128 character password privately enter kare; old password first-time setup mein required nahi.
- [ ] Save success ke baad Student Dashboard aaye; authorized inspection se onboarding/profile state verify ho.
- [ ] Refresh aur logout karo. Naye password se `/login` par returning login test karo.
- [ ] Forgot password se new recovery link mangao; recovery screen, password save aur subsequent login verify karo. Existing user password ko bina unki action ke change nahi karna.
- [ ] Expired/consumed link safe error de; invalid non-college signup reject ho; rapid resend rate-limit ko respect kare.

**Check:** har action ka PASS/FAIL aur timestamp likho. Email arrival, password save aur returning login teen separate results hain. Pehle sirf link setup page tak aane ki confirmation mili thi; full flow PASS nahi hai.

## 5. Actual hostel rooms import karo

**Kahan:** Admin login → Rooms (`/admin/rooms`). Existing 2 hostels aur 16 floors reuse honge.

Pehle owner ground/one-based floor labels aur exact room-to-floor/block list confirm kare. Aryabhatta 327 ko guessed floor par add mat karo.

1. Existing hostel choose karo, actual floor label verify karo, correct block select/enter karo.
2. Import room records → Download blank CSV template. File mein sirf `room` header hai; koi sample fake room nahi hai.
3. Us selected floor/block ke verified room identifiers neeche ek per row likho. Spreadsheet mein column Text rakho taaki leading zero na hate. UTF-8 CSV save karo.
4. File choose karke import karo. Ek file: 1–500 rooms, maximum 32 KB, single `room` column. CSV selected ho to pasted text ignore hota hai.
5. UI list aur hosted `rooms` rows mein count/location compare karo. Same CSV dobara import se duplicates create nahi hone chahiye. Existing records unchanged rehne chahiye.
6. Edit/deactivate zarurat par Admin se karo. Student form mein sirf active mapped room selectable ho. Existing complaints ko delete mat karo.

Private: resident details CSV mein nahi chahiye. Template location `public/room-import-template.csv`. Actual approved room mapping missing hai, isliye latest verified real room count **0** hai.

## 6. Staff invitation aur activation

**Kahan:** Admin → Staff Management. Authorized name/email, UI ka valid department aur allowed hostel(s) select karo. Phone optional ho to bina zaroorat collect mat karo.

Admin Add Staff se private invitation generate kare. Ye existing flow SMTP ke bina chal sakta hai: single-use link 48 hours valid hai. Staff ko trusted private channel se personally share karo. Link public group, report ya screenshot mein mat daalo. Is task mein koi link bheja nahi gaya hai.

Staff link open kare, khud password set karke activate kare, phir normal login kare. Expired link par Admin naya invite issue kare. Student signup se Staff role nahi milna chahiye. Already-active Staff ke password ko recreate mat karo.

**Check:** Staff account ACTIVE ho, refresh/logout/login chale; allowed hostel/department aur assigned complaints dikhein; unassigned/out-of-scope complaint API access deny ho. UI hiding alone authorization proof nahi hai. Live test abhi nominated identity ke bina BLOCKED hai.

## 7. Ek real complaint ka complete test

**Kahan:** Student preview dashboard → New complaint; Admin Overview; nominated Staff dashboard; Supabase Table Editor for authorized database comparison.

- [ ] Student actual configured Hostel → Floor → Room → Category choose kare, recognizable authorized test title/details aur non-sensitive real test photo upload kare. Submit ek baar kare; retry duplicate create na kare.
- [ ] Database row mein complaint ID, student ID, hostel/floor/room references, category, description, server timestamp aur attachment relation check karein. Private photo bucket public mat karo.
- [ ] Admin Overview mein actual thumbnail/full preview, fields, IST time aur newest-first order verify karein. New notification ka chronological order check karein.
- [ ] Admin correct Staff assign kare. Staff photo/location dekhe, valid status update kare aur existing workflow ke mutabik work complete kare.
- [ ] Student ko same status dikhe aur established resolution confirmation complete kare.
- [ ] Evidence cleanup sirf final closure aur retention eligibility ke baad check ho. Unresolved complaint ki photo delete nahi hogi.

Report mein private evidence reference, complaint ID aur timestamps use karo; photo URLs/tokens aur personal data public mat karo. Full chain abhi **BLOCKED** hai.

## 8. Android aur iPhone test

**Kahan:** same approved HTTPS preview, actual Android Chrome aur iPhone Safari. Localhost desktop test phone test nahi hai.

Har device par login, email link redirect, installation/Add to Home Screen where supported, camera photo permission/upload, preview, room selection, complaint submit, navigation, keyboard, refresh, session persistence aur logout test karo. Actual app notifications aur status updates check karo; push notification delivery bina implementation/evidence ke claim mat karo. Offline/reconnect par draft/error behavior aur duplicate submit bhi check karo.

Device model, OS/browser version, date, result aur non-sensitive screenshot reference likho. No device ho to **BLOCKED**. Browser-emulated tests ko alag rakho. APK/IPA built nahi hai.

## Final approval se pehle

Har critical test PASS hone ke baad hi 5–10 consenting students, existing Admin aur nominated Staff ka controlled pilot propose hoga. Abhi publish/rollout approval nahi maangi ja rahi: sender, room mapping aur Staff nomination pehle complete karne hain. Public preview deployment ke liye aapki explicit approval required hai, kyunki aapne is task mein publication ko approval-gated rakha hai.

Owner abhi ye non-secret details de sakta hai: sender address/provider (ya approved relay), Aryabhatta 327 ka floor/block/numbering, Staff name/email/department/hostel, aur existing Netlify site/account availability. Credentials provider dashboards mein privately configure karein.

Quota full, login failure, permission leak ya lost evidence par pilot stop/hold karo; paid upgrade ya database reset mat karo. Final status `CAMPUS_FIX_PILOT_ACTIVATION_REPORT.md` mein hai.
