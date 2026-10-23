# Campus Fix v1.0.0-rc.1 — launch guide

**Abhi decision NOT READY hai.** Local build aur 150 automated tests pass hain. Real student login, actual room mapping, staff lifecycle aur phone installation ka acceptance pending hai. APK/IPA abhi nahi bana. Is guide se controlled testing karo; public launch mat assume karo.

## Website run karo

PowerShell mein `C:\Users\sujit\Downloads\campusfix-ai-starter\campusfix-ai` kholo:

```powershell
$env:PATH = 'C:\Users\sujit\Downloads\campusfix-ai-starter\.runtime\node-v22.16.0-win-x64;' + $env:PATH
npm.cmd run dev
```

Is computer par http://localhost:3000/login open karo. Agar server already chal raha hai to doosra start mat karo. Production candidate test ke liye `npm.cmd run release:check`, phir `npm.cmd start` use karo. `.env.local` private rakho; passwords ya keys chat/Git mein mat bhejo.

## Admin, Student aur Staff

Admin existing account se same login page par sign in kare. Admin → Hostels / Rooms mein actual floor numbering aur real rooms configure kare. Aryabhatta 327 diya gaya hai, lekin floor/numbering confirmation abhi chahiye. System har hostel mein 8 floors enforce karta hai; room number dekhkar floor guess nahi karta.

Student official `@nitp.ac.in` email se verification request kare. Email link open → password create → dashboard. Supabase active provider hai; purana Clerk re-enable nahi karna. Roster approval restriction nahi hai. General email-delivery readiness currently off hai; operator ko approved delivery aur complete real flow verify karna hai. Test email se setup screen khulna confirm hua hai, password-login complete hona abhi confirm nahi hua.

Staff ko Admin → Staff se authorized invitation/account setup milega. Staff apna password privately set kare. Same login se staff dashboard khole. Department/hostel permissions backend par enforce hote hain. Abhi real staff profile/invite nahi hai; kisi random email ko invitation mat bhejo.

## Real-world acceptance

Student login ke baad Hostel → Floor → Room select kare, category aur details de, camera/gallery image preview check kare aur submit kare. Failure par text retain hota hai; retry karo ya photo remove karke text-only report bhejo. Admin actual image, location aur IST timestamp check kare. Admin authorized worker ko assign kare; staff work status update kare; student/admin change verify kare. Sirf verified resolution ke baad cleanup policy evidence remove karti hai. Ek real authorized test record use karo; dummy production records mat banao.

## PWA phone par install

Public HTTPS deployment URL chahiye. Laptop ka `localhost` phone par same app nahi kholta. Current public URL verified/published nahi hai.

- Android Chrome: approved HTTPS website open → browser menu → Install app / Add to Home screen, agar available ho.
- iPhone Safari: approved website → Share → Add to Home Screen.

Ye platform instructions hain; physical install abhi test nahi hua. App ko login/backend internet chahiye. Offline message aata hai, private complaints cache nahi hote. Update button report save karne ke baad use karo; active upload/submission refresh block karta hai. Ordinary web update ke liye PWA reinstall usually needed nahi hota, lekin browser update lifecycle vary kar sakta hai.

## Android APK aur iOS

APK file abhi nahi hai. Current Next.js server/cookie flow ko blindly static export ya remote-URL native wrapper mein mat badlo. Pehle release checklist pass karo, phir reusable UI ka supported local mobile bundle aur same-backend native session adapter implement/test karo. Android Studio/SDK aur authorized emulator/device required hain. Successful debug build ke baad hi actual APK path se install/test karo; debug APK production release nahi hai.

Windows par Xcode unavailable hai. iOS compile/test ke liye compatible Mac/Xcode chahiye. PWA Safari flow pehle verify karo. Future native build commands, permissions, secure auth aur tool dependencies [mobile deployment guide](CAMPUS_FIX_MOBILE_DEPLOYMENT_GUIDE.md) mein hain. App Store/Play publication free assume mat karo; koi membership/payment enable nahi karna.

## Update publish aur bug fix

Local Git branch `release/v1.0.0-rc.1` hai; remote connected nahi. Baseline `c97433a` preserved hai. Code change se pehle branch banao, issue reproduce karo, minimal fix/test add karo, `npm.cmd run release:check` run karo. Six-width browser evidence aur real-account acceptance review karo. `.github/workflows/release-check.yml` future remote checks ke liye prepared hai; abhi hosted CI run nahi hua.

Existing free host/account identify karke reviewed preview deploy karo, APP_URL/Auth redirect configuration privately set karo, preview verify karo. Sab live gates pass hone ke baad owner production release approve kare. CI mein auto production deploy nahi hai. Secrets, audit exports aur `.env.local` Git mein add mat karo. Free quota khatam ho to rollout pause karo, paid upgrade automatic mat karo.

## Bad update rollback

Active folder ko reset/delete mat karo. Separate checkout banao:

```powershell
git worktree add ../campusfix-rollback c97433a
```

Us folder mein dependencies install karo, existing environment securely provide karo, build/test karo. Hosting connect hone ke baad uska previous tested deployment restore/redeploy karo. Database schema 013 rehne do; users/complaints/floors delete ya Supabase reset mat karo. Source checkpoint `../.safety/release-before-v1.0.0-rc.1` bhi preserved hai, environment secrets usmein excluded hain. Proper provider backup ke bina DB data restore mat karo; local row export complete Auth/storage backup nahi hai.

Current release evidence aur exact blockers: [release checklist](CAMPUS_FIX_RELEASE_CHECKLIST.md).
