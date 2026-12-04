# SEJANE REELE AND CELE REVIEW AND STUDY HUB

## Included files
- `index.html` — page shell and branding
- `app.js` — existing application plus fixes and new menu features
- `style.css` — existing dark electrical theme plus wall, stories, calculator and media styling
- `sejane_social_profile_media_patch.sql` — Supabase profile/directory, friend-request, wall, stories, media and organization-photo setup

## Apply the update
1. Back up the currently deployed site's `index.html`, `app.js`, and `style.css`.
2. In Supabase Dashboard → SQL Editor, run `sejane_social_profile_media_patch.sql`.
3. Confirm the `community-media` bucket exists in Storage (the SQL creates it).
4. Replace the three website files with the three files in this folder. Keep `app.js` at the same root level as `index.html`.
5. Deploy the folder to Netlify and sign in again. Test first with a non-CEO reviewee account and then with the CEO account.

## Important limitations / setup notes
- Social wall posts support text and one photo/video attachment; the existing comments and emoji reaction counters remain.
- Stories are designed to expire after 24 hours. Uploaded media is limited in the UI to 25 MB for stories, 50 MB for wall posts, and 100 MB for Music & Video Hub uploads.
- Music & Video Hub plays uploaded browser-supported audio/video formats. Use media that you own or have permission to share.
- The scientific calculator provides common scientific operations and DEG/RAD modes. It is a browser calculator, not a certified replacement for a physical Canon calculator.
- Browser notifications can alert about new messages while the site is open and the browser has granted permission. Notifications while the site/browser is fully closed require a service worker plus a server-side Web Push/VAPID sender and are not enabled by this front-end patch. Announcement push notifications also need a server-side event sender.
- Existing tables such as `announcements`, `messages`, `question_banks`, `questions`, and `friend_requests` are not replaced. The SQL creates `friend_requests` only if it is missing.
- Never put a Supabase `service_role` key in `app.js`; only the publishable/anon key belongs in browser code.
