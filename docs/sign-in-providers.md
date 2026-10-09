# Google and Apple sign-in

The code is in place. Each button appears on the sign-in page as soon as its provider is switched
on in Supabase Auth, so nothing changes until you add the keys below.

People who already signed up with an email code and later use Google or Apple with the same
address end up in the same account. New accounts start with a placeholder handle, as with email
sign-up. Quire doesn't publish the name or photo the provider shares.

## Google (free)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project, for
   example "Quire".
2. **APIs & Services → OAuth consent screen**: choose _External_. Set the app name (Quire), a
   support email and the authorized domain `quire.blog`. Quire only asks for the basic scopes
   (`openid`, `email`, `profile`), so Google doesn't need to review the app.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type _Web
   application_. Under **Authorized redirect URIs** add:
   - local: `http://127.0.0.1:54321/auth/v1/callback`
   - production: `https://<your-project-ref>.supabase.co/auth/v1/callback`
4. Copy the client ID and client secret.

**Local:** create `supabase/.env` (git-ignored) with

```
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=…
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=…
```

then set `enabled = true` under `[auth.external.google]` in `supabase/config.toml`, and restart
with `supabase stop && supabase start`. Your data is kept.

**Production:** in the Supabase dashboard, open **Authentication → Providers → Google** and paste
the same two values. Then open **Authentication → URL Configuration**: set _Site URL_ to
`https://quire.blog` and add `https://quire.blog/**` to _Redirect URLs_.

## Apple (paid)

Apple requires an [Apple Developer Program](https://developer.apple.com/programs/) membership
($99 a year), and its return addresses must be HTTPS. That means it can't be tried on localhost:
test it on a deployed site.

1. **Certificates, Identifiers & Profiles → Identifiers**: create an _App ID_ with _Sign in with
   Apple_ enabled.
2. Create a _Services ID_ (for example `blog.quire.signin`). This is the client ID. Enable _Sign
   in with Apple_, add the domains `quire.blog` and `<your-project-ref>.supabase.co`, and the
   return URL `https://<your-project-ref>.supabase.co/auth/v1/callback`.
3. **Keys**: create a key with _Sign in with Apple_, then download the `.p8` file and note the Key
   ID and your Team ID.
4. In the Supabase dashboard, open **Authentication → Providers → Apple**. Enter the Services ID,
   then generate the client secret from the `.p8` key (Supabase's Apple guide links a generator).

The Apple client secret expires after at most six months. Set a reminder to generate a new one, or
Apple sign-in stops working.
