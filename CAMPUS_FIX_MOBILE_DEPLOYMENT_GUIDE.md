# Campus Fix mobile deployment — Roman Hinglish

Abhi web/PWA code ready-for-testing hai. Native release ready nahi hai. APK ya IPA abhi bana nahi hai. Real college password-login, actual room mapping aur hosted photo/staff lifecycle test complete hone ke baad hi native packaging shuru karni hai.

## Website kaise chalayein

PowerShell mein `campusfix-ai` folder kholo. Node 22 use karo:

```powershell
$env:PATH = 'C:\Users\sujit\Downloads\campusfix-ai-starter\.runtime\node-v22.16.0-win-x64;' + $env:PATH
npm.cmd run dev
```

Is computer par http://localhost:3000/login kholo. Phone par `localhost` phone ko refer karta hai, laptop ko nahi. Installable phone PWA ke liye existing public HTTPS hosting URL chahiye; koi domain kharidna zaroori nahi. Is task mein public hosting publish nahi hui.

Production verification:

```powershell
node --test --test-concurrency=1 tests/*.test.mjs
npm.cmd run build
npm.cmd start
```

`.env.local` private rakho. Service-role key, SMTP password, Clerk secret ya signing keys browser/mobile bundle mein mat daalo. Active login Supabase Auth hai; installed Clerk package ko dekhkar provider change mat karo.

## Hostel aur room setup

Admin → Hostels mein hostel select/create karo; Ground–7 ya 1–8 actual convention choose karo. Har hostel ke exactly 8 floor records hain. Admin → Rooms mein correct floor label aur real room numbers add/import karo. Aryabhatta 327 ka floor confirmation abhi pending hai. Room number se floor guess nahi karna. Purane reports ka original location preserved hai.

## PWA install

Android Chrome mein HTTPS Campus Fix website kholo; menu se Install app/Add to Home screen use karo, agar browser option de. iPhone Safari mein Share → Add to Home Screen use karo. Physical installation abhi test nahi hui.

PWA existing website aur same Supabase account use karti hai. Offline hone par message/offline page milega; private complaints aur photos offline save nahi hote. Report submit karne ke liye internet chahiye. Update button tab dabao jab report save ho; upload/submission ke beech reload block hai. Unsaved report discard karne se pehle confirmation milti hai. Draft refresh ke baad automatically restore hone ka claim nahi hai.

## Login aur photo ka flow

Official `@nitp.ac.in` mailbox verify karo → password setup → sign in. Owner ne latest verification link se setup screen khulna confirm kiya; password sign-in ka final confirmation pending hai. Staff aur Admin ke permissions server/database par enforce hote hain. Real staff invitation flow ko authorized account se test karna baki hai.

Report form mein Hostel → Floor → Room choose karo, category/title/description bharo. Camera ya gallery se photo choose karo. Preview check karo; image 1280 pixels aur maximum 512 KB tak compress/re-encode hoti hai. Upload progress dikhta hai; failure par text retained hai, retry ya photo remove kar sakte ho. HEIC browser decode na kare to iPhone Camera ka Most Compatible/JPEG option use karo. Private photo ka short-lived signed link sirf authorized users ko milta hai. Verification ke baad closure-cleanup policy photo remove kar sakti hai.

## Android: abhi kyun blocked hai

Current Next.js server routes/cookies ko static export mein convert karke working app assume nahi kar sakte. Remote website URL ko Capacitor production shortcut banana bhi selected architecture nahi hai. Pehle QA report ke live gates complete karo.

Uske baad alag local mobile frontend banao, existing UI reuse karo, aur existing HTTPS backend ke supported token/session adapter se connect karo. Same Supabase user IDs aur RLS/roles use honge. Secure native storage, PKCE redirect, verified deep links, refresh/logout aur upload authorization implement/test karo. Web server ko replace nahi karna.

Compatible free Android Studio/SDK install karne ke baad, **sirf prepared mobile frontend directory mein** conditional steps honge:

```text
npm install @capacitor/core@8 @capacitor/android@8
npm install -D @capacitor/cli@8
npx cap init
# Owner-approved app ID aur built local webDir configure karo.
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Ye commands current Next.js root par abhi mat chalao. Valid local bundle aur QA gates pehle chahiye. Android Studio se debug APK build karo, ya generated `android` folder mein `gradlew.bat assembleDebug`. Successful build ke baad usual debug artifact `app/build/outputs/apk/debug/app-debug.apk` hota hai; abhi file exist karne ka claim nahi hai. Authorized device/emulator par `adb install -r <actual-apk-path>` se test karo. Debug APK signed production release nahi hota. Keystore/password repository mein mat rakho.

Camera/picker ke liye minimum supported permissions, keyboard resize, back navigation, resume/session restore aur denied/cancelled capture test karo. Production HTTPS use karo. Google Play distribution ka one-time registration fee hai; zero-budget mein payment mat karo. [Official Play Console requirements](https://support.google.com/googleplay/android-developer/answer/6112435).

## iOS: Mac/Xcode par future steps

Windows machine par Xcode compile nahi hua. Compatible Mac/Xcode milne aur web/native-auth gates pass hone ke baad same prepared mobile frontend mein `@capacitor/ios@8` install karke `npx cap add ios`, `npx cap sync ios`, `npx cap open ios` run karo. Xcode mein approved bundle ID, development team, icon/launch appearance aur actually-used camera/photo permission descriptions configure karo. Simulator aur authorized iPhone par full lifecycle test karo.

Free Apple account personal development testing ke liye options de sakta hai; public App Store distribution alag enrollment/eligibility mangta hai. Membership purchase ya paid cloud build mat activate karo. [Apple account information](https://developer.apple.com/help/account/basics/about-your-developer-account).

Current compatible-tool requirements: [Capacitor environment](https://capacitorjs.com/docs/getting-started/environment-setup), [configuration constraints](https://capacitorjs.com/docs/config). Installation se pehle versions verify karo.

## Updates aur bug fixes

Web/PWA: bug reproduce karo → regression test add/run karo → production build → database migration rehearsal agar needed ho → existing host par reviewed deployment → smoke test. Worker update user action se activate hota hai; reports/private responses cache nahi hote. Public offline assets badalne par worker cache version increment karo.

Native: locally bundled code/plugin/permission changes ke liye naya binary build aur appropriate distribution chahiye. Hosted website update native bundle automatically replace nahi karta. Unreviewed remote-code injection/OTA add mat karo.

Current release candidate version `1.0.0-rc.1`, complaint cursor schema `2`, DB migration `202610230013`. Public native API version abhi introduce nahi hua. Native client ship karne se pehle `/api/v1` contract ya compatible explicit versioning, minimum-supported-client policy aur old-client upgrade response define karo. New floor/room IDs mandatory hain; old complaint forms bina IDs ke clear 400 error receive karte hain. Old browser tabs refresh karna padega; silent wrong location save nahi hota.

Hosting, email, Supabase aur storage ke free-tier limits monitor karo. 10,000 registered users ko 10,000 simultaneous users assume mat karo. Paid upgrade, billing, store enrollment ya domain purchase is work mein nahi kiya gaya.
