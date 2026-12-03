SEJANE REE REVIEW — CEO MEMBER LIST + PUBLIC REVIEWEE PROFILES

WHAT THIS UPDATE ADDS
1. CEO-only menu item: “CEO · Member Activity”.
2. CEO dashboard shows signup records and login events with email and date/time.
3. Existing accounts are backfilled into the signup list when the SQL patch is run.
4. Reviewees & Friends now has profile previews for search results, suggested reviewees, pending requests, and friends.
5. Public profile preview shows profile photo, cover photo, bio, nickname, school, and online/offline indicator.
6. Message button appears on another person's profile only when the two accounts are already friends. Non-friends see Add friend instead.
7. Public profile directory intentionally excludes private birthday and address fields.

INSTALLATION
1. Open Supabase Dashboard → SQL Editor.
2. Run supabase_ceo_member_directory_patch.sql.
3. Replace the website's app.js with the app.js included in this package.
4. Keep the existing index.html and style.css unchanged.
5. Deploy the website and hard-refresh the browser (Ctrl+Shift+R).
6. Sign in using the CEO account configured in app.js: andriesejane8@gmail.com.
7. Open Menu → CEO · Member Activity. Use Refresh to reload the latest events.

IMPORTANT
- This requires the same Supabase project configured in app.js.
- The SQL trigger records new Auth signups and subsequent Supabase last-sign-in updates. It also backfills existing auth.users accounts as signup records.
- The CEO activity table is readable only by the configured CEO email through RLS.
- Reviewee profile cards use a restricted public view; they do not expose birthday or address.
- Preview Mode cannot show real registered accounts or real login activity.
- These changes are not deployed automatically. Run the SQL and upload app.js to your hosting provider.
