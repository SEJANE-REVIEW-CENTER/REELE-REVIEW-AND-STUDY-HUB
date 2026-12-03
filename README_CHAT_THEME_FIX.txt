SEJANE REE REVIEW — CHAT REACTIONS & THEME FIX

Included:
- Community reaction reads/writes now use the `emoji` column, matching the Supabase schema.
- Private Messenger message bubbles now show 👍 ❤️ 😂 🔥 👏 reactions with counts and selected state.
- Users can toggle their own reactions on private messages.
- Settings now displays a visible Midnight Ocean theme card and an Apply button. Midnight Ocean remains the only theme option, as requested earlier.

Install:
1. Back up the current deployed app.js.
2. Run supabase_chat_reactions_fix.sql in Supabase SQL Editor.
3. Replace the deployed app.js with this package's app.js.
4. Deploy/publish the site, then hard refresh with Ctrl+Shift+R.
5. Test reactions using two signed-in accounts: post a community message, react; then send a private message and react to it.
6. Open Menu > Theme & Settings and click Apply Midnight Ocean.

Notes:
- This package does not deploy itself or execute SQL against your Supabase project.
- Browser Preview Mode reactions are temporary and reset when the page/session is restarted.
- Persistent reactions require the SQL patch and authenticated Supabase accounts.
