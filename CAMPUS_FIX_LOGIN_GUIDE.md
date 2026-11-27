# Campus Fix — NIT Patna login guide

**Abhi ka status: hosted database migrations apply ho gayi hain aur database setup error fix ho gaya hai.** Existing Admin ka real session, dashboard, reload aur logout test pass hua. Admin password login aap apna password set karke test karein. Private recovery file: `../.safety/owner-recovery-1792750153132/open-recovery.html`. Student/Staff successful login aur student email delivery abhi test nahi hui; approved roster aur staff invitation abhi configure karne hain. Purane blocked-migration notes ke liye latest `CAMPUS_FIX_PROGRESS.md` ko priority dein.

## Common login

Local app ka verified login URL: [http://localhost:3000/login](http://localhost:3000/login).

Sabhi users isi page par registered email aur apna password use karenge. Role choose karne ka button nahi hai. Backend saved role check karke Student, Staff ya Admin dashboard kholega. Production URL is investigation mein verify nahi hua, isliye koi production link invent nahi kiya gaya.

## Admin — pehle existing access recover karna

Existing Admin record active hai aur uska verified Supabase Auth identity ID match karta hai. Naya Admin banane ki zarurat nahi hai. Existing ID, role aur complaints preserve kiye gaye hain. Password abhi reset nahi hua.

1. Deployment owner ko Supabase CLI mein login complete karna hai. Exact CLI path aur migration commands `docs/NITP-AUTH-IMPLEMENTATION.md` mein hain. Token/password chat mein paste mat karo.
2. Hosted migrations verify aur apply hone ke baad project folder mein run karo:

   ```powershell
   node --env-file=.env.local scripts/nitp-owner-recovery.mjs --issue
   ```

3. Yeh operator-only command existing active Admin aur verified matching identity check karta hai. Phir private `.safety` folder mein `open-recovery.html` banata hai. Link console ya public page par print nahi hota, email send nahi hoti, role change nahi hota.
4. Apne computer par woh private file kholo aur recovery link click karo. Apna 12–128 character password set karo. Link single-use hai aur provider expiry apply hoti hai; verification ke baad password-setting window 15 minutes hai. File kisi aur ko share mat karo.
5. Password save hone ke baad common login par email aur naya password use karo. Old sessions cutoff ke through deny honge.

**Current blocker:** recovery command ne missing hosted session columns detect kiye aur safely stop kiya. Koi recovery link ya password create/change nahi hua. Admin dashboard access abhi prove nahi hua.

First Admin is project mein already exists. Public Admin signup/bootstrap disabled hai; old `ADMIN_EMAILS` list se role grant nahi hota. Kisi fresh empty deployment ka bootstrap is run mein test nahi hua; existing project par duplicate Admin bootstrap mat chalao.

## Student

1. College administrator current authorized roster mein exact email, enrollment number aur name approve/import karega. Faculty bhi `nitp.ac.in` use karte hain, isliye sirf email domain enough nahi hai.
2. Common login se **Create Student Account** kholo. Sirf exact `@nitp.ac.in` accepted hai. Gmail, other colleges, subdomains aur lookalike domains rejected hain.
3. Apna password set karo. Email verification request tabhi chalegi jab approved free SMTP setup aur actual inbox delivery test complete ho.
4. College inbox mein confirmation link kholo. Backend verified email + current roster + active profile check karke Student access deta hai.
5. Returning login: wahi college email aur password. Har protected Student request aur database RLS read par eligibility dobara check hoti hai. Enrollment revoke hone par purani session se access nahi milega.
6. Password bhoolne par **Forgot Password?** use karo. Recovery email delivery setup required hai. Administrator credentials/password share nahi karega.

**Email delivery status:** abhi verified nahi. `AUTH_EMAIL_DELIVERY_READY` default false hai. Isko sirf SMTP configure karne aur authorized test mailbox mein actual verification/recovery message receive hone ke baad true karo. Verification bypass nahi ki gayi.

### Purane non-college email wale students

3 existing students ko college-email re-verification chahiye. Unke historical accounts/complaints delete nahi kiye gaye.

1. Admin nayi official email ko authorized roster mein approve kare.
2. Login page par **Existing student with a different email?** kholo. Existing email/password aur nayi `@nitp.ac.in` email do.
3. Provider ke secure email-change messages old aur new inbox mein confirm karo. Supabase mein secure email change enabled rehna chahiye. Free SMTP setup ke bina yeh flow blocked rahega.
4. Admin **People & access → Link a re-verified student email** mein existing student UUID use kare. Backend provider-verified email aur roster dobara check karega. UUID aur complaint ownership same rahenge; inactive account automatically activate nahi hoga.
5. Nayi college email se dobara login karo. Agar old inbox/credentials available nahi hain, college identity verification aur deployment-owner assistance required hai; duplicate profile mat banao.

## Staff

Staff public signup nahi karte; Student-only domain rule Staff par apply nahi hota.

1. Admin **Staff Management** mein staff name, authorized email, department aur hostel assignments save kare.
2. New invitation ke liye private 48-hour, single-use link generate hota hai. Admin verified college channel se intended staff ko privately dega. Automatic email/SMS nahi bheja jata.
3. Staff invitation link kholkar apna password set karega. Backend current invitation, active membership, department aur hostel scope verify karega.
4. Uske baad common login par real staff email + password use hoga; backend Staff dashboard select karega.
5. Expired invite/recovery ke liye Admin **Staff invitations & recovery** se naya link issue kare. Reissue old unused credential ko invalidate karta hai. Disabled staff ko invitation se reactivate nahi kiya ja sakta.
6. Assignments edit karna, deactivate/revoke karna aur reactivation Staff Management mein hai. Historical complaints preserve rahengi.

**Staff hosted test status:** existing hosted data mein zero Staff profiles hain. Real invitation acceptance aur Staff login abhi test nahi hua; local SQL/API tests pass hue hain.

## Zero-cost setup aur exact remaining owner actions

- Supabase CLI login complete karo, reviewed pending migrations apply karo, remote history/catalog verify karo.
- Existing free college SMTP use karo agar authorized aur available ho. Alternative: Brevo ka verified free plan 300 email/day aur no-card option deta hai; account/sender approval aur inbox test phir bhi required hain. Koi account ya billing yahan activate nahi ki gayi.
- Supabase default mailer arbitrary student addresses ke liye production email service nahi hai. Supabase SAML SSO Pro+ plan mangta hai; isliye use enable nahi kiya.
- Authorized `@nitp.ac.in` test mailbox aur current student roster provide/configure karo. Passwords/API keys chat mein mat bhejo.
- Uske baad real Admin, Student, Staff, recovery, refresh/logout aur mobile acceptance checks complete karne hain.

Technical evidence aur exact blocked steps: `docs/NITP-AUTH-IMPLEMENTATION.md`. Hosted success ka claim tabhi hoga jab migrations aur actual authorized sign-ins verify ho jayenge.
