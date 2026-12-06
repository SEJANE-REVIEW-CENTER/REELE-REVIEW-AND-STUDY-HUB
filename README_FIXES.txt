SEJANE REE REVIEW HUB - PATCHED FILES

Replace the existing index.html, style.css, and app.js with the files in this ZIP.
Keep all three files in the same project folder.

Changes:
1. Practice mode now has a live "Mistakes to Review" panel beside the active question.
   Wrong answers appear immediately, show the selected and correct option, and can be clicked
   to jump back to the question and read its explanation. The existing instant correction remains.

2. Voice/video call handling was improved:
   - Dedicated remote audio playback element
   - Remote video playback handling
   - ICE candidates arriving before the offer/accept are buffered instead of discarded
   - Better connection status and cleanup

Important calling requirement:
- Calls require HTTPS (Netlify provides HTTPS) and microphone/camera permissions.
- The project currently uses public STUN servers only. STUN does not relay media.
  Some networks/NAT/firewalls require a TURN relay server. For reliable Messenger-like calls
  across different networks, configure a TURN provider and add its ICE server credentials
  to the callIceServers array in app.js. Do not publish private TURN credentials in a public repo.
- Both users must be signed in to real accounts with Supabase Realtime enabled. Preview/demo mode
  intentionally does not support calls.
