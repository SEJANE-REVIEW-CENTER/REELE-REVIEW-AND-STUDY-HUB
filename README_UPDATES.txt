SEJANE REE REVIEW HUB — FEATURE UPDATE

Included files:
- index.html
- style.css
- app.js

Changes:
1. After a regular practice quiz, the completion screen offers a separate Mistakes Review containing only the questions answered incorrectly. The learner can retry that mistakes set.
2. Added red notification dots for unread Announcements and Community Chat in the main navigation and menu hub. Private messages keep their existing unread counter. Read state is stored per signed-in browser/device using localStorage.
3. Added separate Public Bank and My MCQ Bank views. My MCQ Bank lists all banks owned by the signed-in user, including custom subjects. New banks are private by default; enable the Public Question Bank checkbox only when you want to share a bank.
4. CEO can delete an announcement only when the CEO account is its author. Supabase RLS must allow the author to delete their own announcement.
5. Expanded file pickers in private messages, community chat, and resources to accept any file type. Video attachments can be played inline. Group chat attachments upload to the existing chat-files bucket and are shared as a link in the group message.

Important Supabase requirements:
- Existing `chat-files`, `community-files`, and `study-resources` Storage buckets must exist and have upload/read policies for the intended members.
- `messages` and `community_messages` must have their existing attachment_url, attachment_name, attachment_type, and attachment_size columns.
- Group chat stores attachment links in the message body, so it does not require new chat_group_messages attachment columns.
- Increase the Supabase Storage global/bucket file-size limit if you need to send large videos or workbooks. The browser file picker accepts all file types, but Supabase policies and size limits still apply.
- The notification dots use browser-local read state. A user on another browser/device may see the dot until they open that section there too.
- Ensure the announcements table has author_id and that RLS permits the CEO/author to delete their own announcement. The app checks author_id = the signed-in user before issuing the delete.

Deployment:
1. Back up your current Netlify files.
2. Replace the deployed index.html, style.css, and app.js with these three files.
3. Deploy the site.
4. Test with two separate accounts: answer a quiz incorrectly, check the Mistakes Review, publish an announcement as CEO, and test private/community/group/resource file uploads.

Validation:
- app.js passed `node --check` (JavaScript syntax validation).
- Actual Supabase upload permissions, RLS policies, and two-account live behavior must still be tested in your project.
