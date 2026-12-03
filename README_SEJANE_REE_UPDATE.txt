SEJANE REE REVIEW — TARGETED WEBSITE UPDATE

Included files:
- index.html
- app.js
- style.css (retained; no broad redesign)
- supabase_profile_bio_cover_patch.sql
- supabase_sejane_features_patch.sql

What this update addresses:
- Completed/forfeited duels are moved out of Active Matches; completed results appear in Battle History.
- A player who has already finished a match cannot re-enter it. The remaining opponent can finish; the match is then marked completed and the winner is recorded.
- Forfeit ends the match, records the non-forfeiting participant as winner, and the other player's active session checks for the end state.
- Live in-match score/leaderboard panel refreshes during play.
- Completed, declined, and cancelled history entries can be hidden/deleted from the current account without deleting the opponent's shared record.
- Adds a student Study Journal & Notes menu page with title, topic grouping, save, and delete. Notes are stored locally in that browser/device.
- Adds an Announcements mailbox. CEO can publish; signed-in students can read but cannot reply.
- Professional Community Chat & Games menu wording and prior profile/theme updates are retained.

IMPORTANT SETUP:
1. Back up your current website files and database first.
2. Replace index.html and app.js with the included files. Keep style.css as included.
3. Run supabase_profile_bio_cover_patch.sql if you have not already run it.
4. Run supabase_sejane_features_patch.sql in Supabase SQL Editor. This creates the announcements table and the participant-only delete policy for completed match history, and ensures match lifecycle fields exist.
5. Deploy the updated files and hard-refresh the site.

Limitations / notes:
- The Journal uses browser localStorage. Entries stay on the same browser/device and are not synced across devices.
- Announcements require the SQL migration and the existing Supabase RLS setup. Per-account Battle History removal is stored locally in the browser.
- A match already in the database with no finished flags and a non-completed status is treated as active because the app cannot safely infer that it was completed.
- The app was syntax-checked with Node, but not deployed or tested against your live Supabase project. Run the SQL migration before testing the new database-backed features.
- No CEO/founder profile data was edited.
