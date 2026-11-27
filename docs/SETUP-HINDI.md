# CampusFix ko live kaise karein

Current default authentication is Clerk. Follow [the current rollout guide](PRODUCTION-ROLLOUT.md) for the ten migrations, Clerk integration and account linking. The Supabase email/OTP instructions below apply to legacy rollback mode only.

Code mein verified login, database complaints, admin controls, notifications aur Twilio calls integrated hain. Live credentials aur delivery ko deployment se pehle verify karein. Local tests real email ya call delivery prove nahi karte. Protected APIs ko real verified session chahiye.

## 1. Supabase account aur project

1. [Supabase dashboard](https://supabase.com/dashboard) par apne account se sign up karein.
2. Ek naya project banayein. Database password safe rakhein; chat mein share na karein.
3. Project ke SQL Editor mein `supabase/migrations/` ke saare 8 files filename order mein run karein. Exact order aur existing database recovery ke liye [database guide](../supabase/README.md) padhein. Purane destructive reset ko dobara mat chalayein.
4. Purana `supabase/schema.sql` run **mat** karein. Woh starter blueprint hai. Agar pehle se tables/data hain to naya migration bina review ke unhe replace nahi karega.
5. Project Settings / API se project URL, anon/publishable key, aur service-role/secret key apni local `.env.local` file mein bharein. `.env.example` ko copy karke file banayein. Service key kabhi `NEXT_PUBLIC_` variable mein na rakhein.

```env
APP_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-OR-ANON-KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR-SERVER-SECRET-OR-SERVICE-ROLE-KEY
ADMIN_EMAILS=YOUR-ADMIN-EMAIL
```

`ADMIN_EMAILS` mein aapka Gmail ya koi bhi valid email ho sakta hai. Sirf is authorized email ka OTP verify hone ke baad pehla admin account banta hai. Current signup policy mein kisi bhi domain ka verified student email allowed hai. Admin staff ko kisi bhi email se add kar sakta hai.

## 2. Real email OTP delivery

1. Supabase Authentication mein Email sign-in aur email confirmation enable rakhein.
2. Authentication email settings mein **custom SMTP** configure karein. College SMTP ya apne email delivery provider ke SMTP credentials yahin bharein; application ko SMTP password nahi chahiye.
3. Supabase ka default sender arbitrary college addresses ko OTP bhejne ke liye sufficient nahi hai; woh project-team testing ke liye restricted hai. [Official SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).
4. **Magic Link**, **Confirm Signup**, aur **Invite User** templates mein [database guide ke callback links](../supabase/README.md#email-and-roles) use karein. Token hash app ke `/auth/callback` par verify hota hai.
5. Site URL ko `APP_URL` ke barabar rakhein aur exact `/auth/callback` redirect allow karein.
6. Server restart karein. `/login` par admin email daalein aur inbox mein aaya sign-in link kholein.

## 3. Admin ka pehla setup

1. **Hostels** mein actual college hostels / campus locations add karein. Inactive location par naye reports submit nahi honge, purane records rahenge.
2. **Staff directory** mein naam, email, department aur phone number add karein. Phone international format mein: `+91` ke baad 10 digits.
3. Call alerts ka option enable karein. Staff ko department aur hostel assign karein. App email invitation request karti hai; delivery fail hone par admin ko error dikhta hai. Staff email link verify karke login karega. Shared password nahi banta.
4. **Services & priorities** mein admin ka khud ka phone aur call alerts enable karein.

## 4. Twilio voice calls

1. [Twilio](https://www.twilio.com/try-twilio) account banayein aur Voice setup complete karein.
2. Voice-capable caller number, account credentials, account balance aur destination permissions configure karein. Trial mein sirf allowed/verified destinations par test ho sakta hai. [Official Voice trial guide](https://www.twilio.com/docs/usage/trials/try-out-voice).
3. Production hosting par app deploy karein aur public HTTPS URL ko `APP_URL` mein rakhein. Localhost provider ke call-status callbacks receive nahi kar sakta.
4. Hosting environment mein ye fields bharein:

```env
APP_URL=https://YOUR-DEPLOYED-SITE
TWILIO_ACCOUNT_SID=YOUR-ACCOUNT-SID
TWILIO_AUTH_TOKEN=YOUR-AUTH-TOKEN
TWILIO_FROM_NUMBER=YOUR-VOICE-NUMBER
CRON_SECRET=AT-LEAST-32-RANDOM-CHARACTERS
```

5. Scheduler mein har minute `POST https://YOUR-DEPLOYED-SITE/api/jobs/dispatch` configure karein. Header: `Authorization: Bearer YOUR-CRON-SECRET`. Secret ko scheduler ki secret settings mein rakhein. Repository apne aap external scheduler create nahi karti.
6. High/critical report save hone par app immediate dispatch try karti hai; durable queue aur scheduler bacha hua kaam handle karte hain. Admin manually **Dispatch calls** bhi use kar sakta hai.

Call ka professional message priority, reported problem aur location batata hai aur prompt inspection aur portal update request karta hai. Phone answered hone ka matlab complaint resolved nahi; staff ko portal mein status update karna hoga.

## 5. Final real-world check

- Ek verified student report submit kare; real complaint ID aur uploaded evidence dikhe.
- Concerned department staff aur admin notification dekhein.
- Authorized test recipient ke phone par high/critical alert aaye, aur call status update ho.
- Admin eligible staff assign karke approve kare; staff Work started, In progress aur phir resolution note ke saath Resolved kare.
- Student Verify ya reason ke saath Reopen kare.
- Doosra student report URL khol kar private data access na kar sake.

Live email delivery, production Supabase configuration, public deployment, scheduler aur actual voice delivery ko real accounts ke baad verify karna zaroori hai. Local tests service delivery ka substitute nahi hain.
