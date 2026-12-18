# SkyGrow JARVIS Desktop (Preview)

A standalone Windows desktop shell for the SkyGrow personal aviation assistant.

## Preview features
- Dark amber digital-orb interface with animated particles and orbital rings.
- Text chat and browser-provided speech input/output.
- Supabase Auth sign-in using the same SkyGrow account.
- Calls the authenticated `skygrow-jarvis` Supabase Edge Function.
- Shortcuts to SkyGrow, its GitHub repository, and Supabase dashboard.

## Required backend setup
1. Keep `GEMINI_API_KEY` configured in Supabase Edge Function secrets.
2. Deploy `supabase/functions/skygrow-jarvis/index.ts` as the `skygrow-jarvis` Edge Function.
3. Keep JWT verification enabled.
4. Sign in with the same SkyGrow email/password in the desktop app.

The app uses the public Supabase publishable key already used by the SkyGrow website. It does not contain the Gemini secret or a Supabase service-role key.

## Build
On Windows with Node.js installed:
```bash
npm install
npm run dist
```
The Windows installer is written to `dist/`.

## Current limitations
This is a first desktop prototype, not a fully autonomous computer operator. It cannot yet inspect arbitrary live website pages, change SkyGrow, edit GitHub files, or deploy code automatically. Those capabilities need explicit, permission-controlled integrations and will be added only after the basic assistant is tested.
