# Launch checklist

For sharing Speisekammer with the first invited people. Work from top to
bottom; part 5 is the one to repeat before every wider round.

Last brought up to date on 2026-11-28 (database at migration 0080). The app
is in German and English; labels below are the English ones, with the German
in brackets where it helps to find them.

`<app>` below is the address the app is served from: your own domain once
part 2 is done (for example `speisekammer.040labs.de`), until then the
production domain in Vercel.

## 1. After the deploy

- [x] The `migrate-production` job in GitHub Actions is green, up to
      migration 0080 (checked 2026-11-28). It runs after every merge that
      brings a migration; until it has, the feature that needs it says so or
      fails.
- [ ] Admin → System → **Run check** (Prüfung starten): the schema line says
      0080, and every Claude model answers. This is the only live test of the
      Claude models.
- [ ] `VITE_SIGNUP_OPEN` is **not** set in Vercel (Production). Unset means
      invitation only.
- [x] Admin → System → **Add search words** (Suchwörter ergänzen), once (done
      2026-11-28; the first run stopped with an error, the second finished).
      It gives recipes saved before migration 0080 their German and English
      search words, one small AI call per recipe. New recipes get them when
      they are tagged, so this is not needed again.

## 2. Move to your own domain

Do this before inviting anyone: installed apps, Shortcuts and share links are
tied to the address people first used. Nothing in the code holds the address,
so this is settings only.

A subdomain (for example `speisekammer.040labs.de`) keeps the domain itself
free for other things, and its DNS record does not touch the domain's mail
records.

**Vercel**

- [ ] Project → Settings → Domains → add the new address.
- [ ] Add the DNS record Vercel shows (a CNAME for a subdomain) at your domain
      provider, and wait until Vercel shows the domain as valid. The
      certificate is issued automatically.
- [ ] Keep the old `…vercel.app` address in the list. Links already sent and
      apps already installed keep working through it.
- [ ] If `ALLOWED_ORIGIN` is set (Settings → Environment Variables), **Edit**
      it to `https://<app>` and redeploy. It decides which address link
      previews of shared recipes point to. It does not block anyone: people
      still on the old address are not affected. If it is not set, leave it.

**Supabase** (Authentication → URL Configuration; also in part 3)

- [ ] Site URL: `https://<app>`. Invitation, magic-link and reset emails send
      people there.
- [ ] Redirect URLs: add `https://<app>`, and leave the old address in for as
      long as anyone uses it, or a magic link or reset requested from the old
      address does not come back to it.

**Your own devices**

- [ ] Home Screen app: remove it and add it again from the new address. You
      sign in again, and what is kept on the device (theme, which release
      notes you have seen) starts fresh. Recipes are in the database and are
      not affected.
- [ ] iPhone Shortcuts: both hold the old address in their *Get Contents of
      URL* step. Open the app on the new address, Settings → General → iPhone
      Shortcuts shows the address to use, and change it in both.
- [ ] The app now calls them **In die Speisekammer (Foto)** and **In die Speisekammer (Link)**,
      with the Photos menu labelled "1 Rezept" / "1 Rezept pro
      Bild" and the key question "Dein Speisekammer-Schlüssel".
      Rename the two Shortcuts on the iPhone to match, or the app names a
      Shortcut the phone does not show.
- [ ] After either change: share both again with *Copy iCloud Link* and paste
      the new links into Settings → General → iPhone Shortcuts. Without a
      link there, people get the long build steps instead of the **Add to
      Shortcuts** (Zu Kurzbefehle hinzufügen) button.

**Check**

- [ ] Open `https://<app>`, sign in, and request a magic link: it lands on the
      new address.
- [ ] Admin → System → Run check.

## 3. Supabase switches

Supabase dashboard → Authentication.

- [ ] **Sign In / Providers → Allow new users to sign up: off.** This is what
      actually keeps strangers out; the app only hides the sign-up links.
- [ ] **URL Configuration → Site URL** is `https://<app>`, and the same address
      is in **Redirect URLs**. Invitation, magic-link and reset emails send
      people there. If it still says `localhost`, every email link is dead.
- [ ] **Sign In / Providers → Email → Confirm email: on** (the admin check and
      recipe sharing only trust a confirmed address).

## 4. Sign-in emails through your own domain

Supabase's built-in mailer sends about two emails an hour and is meant for
testing; do this before inviting anyone. Either of two ways: your existing
iCloud mailbox on the domain (enough for the first few people, no DNS
changes), or Resend (the one to move to when the app opens up). Switching
later is only a change of the SMTP fields.

**With iCloud Mail on your domain**

- [ ] In iCloud Mail settings → Custom Email Domain, add the address the mail
      comes from, e.g. `speisekammer@<your-domain>`. Replies arrive there.
- [ ] account.apple.com → Sign-In and Security → App-Specific Passwords: make
      one for Supabase. Changing the Apple Account password revokes it, and
      sign-in emails then fail until a new one is entered.
- [ ] Supabase → Authentication → Emails → **SMTP Settings** → enable custom
      SMTP: host `smtp.mail.me.com`, port `587`, username your iCloud Mail
      address (if that is refused, the custom-domain address), password the
      app-specific password, sender the address from the first step, sender
      name `Speisekammer`. These settings were not tested from this
      repository; the invitation in part 5 is the test.

**With Resend**

- [ ] Create an account at resend.com and add your domain, best as a subdomain
      such as `mail.<your-domain>`.
- [ ] Add the DNS records Resend shows (SPF, DKIM) at your domain provider and
      wait until Resend says **Verified**.
- [ ] Create an API key in Resend.
- [ ] Supabase → Authentication → Emails → **SMTP Settings** → enable custom
      SMTP: host `smtp.resend.com`, port `465`, user `resend`, password the
      API key, sender e.g. `speisekammer@mail.<your-domain>`, sender name
      `Speisekammer`.

**Either way**

- [ ] Supabase → Authentication → **Rate Limits**: emails per hour to 30.
- [ ] **After the app with the new link handling is deployed**, store the
      templates again (the command above). Their links now go to the app
      (`https://<app>/#token_hash=…`), which redeems them when the person
      presses the button; Supabase's own links were used up by whatever opened
      them first (a web.de invitation, 2026-11-29). In this order: stored
      before the deploy, the links would open an app that does not know them.
- [ ] Then invite a second address of your own at the provider the invited
      person uses, and check: the email arrives (inbox or spam), the link
      opens "Welcome to Speisekammer" with the password field, and choosing a
      password signs you in. Open the link a second time afterwards: it must
      say that the link no longer works.
- [x] Email links are valid for 24 hours (**Sign In / Providers → Email →
      Email OTP Expiration**: 86400 seconds; it was one hour, too short for
      an invitation read in the evening) and passwords need 8 characters at
      Supabase too, as in the app (**Minimum password length**; it was 6).
      Both set on 2026-11-29 through the Management API.
- [ ] Store the email templates. They are in this repository
      (`supabase/templates/`, six emails, each in German and English, named
      in `supabase/config.toml`). On your computer, in the project folder,
      with an access token from supabase.com → Account → Access Tokens and
      the project ref from Project Settings → General:

  ```bash
  SUPABASE_ACCESS_TOKEN=<token> SUPABASE_PROJECT_ID=<project ref> node scripts/push-email-templates.mjs --apply
  ```

      Without `--apply` it only lists what it would send. It changes the six
      subjects and texts and nothing else. **Do not use `supabase config
      push`** for this: it would also push this repository's local defaults
      (sign-up open, no custom SMTP, localhost as the site URL) onto the live
      project. After a change to a template, run the command again.
      Stored in the live project on 2026-11-29 and read back; no real email
      was triggered then, so send yourself a magic link to see one.
## 5. Run-through with a second account (about 15 minutes, on an iPhone)

Use an address that is not the admin's.

**Getting in**

- [ ] Supabase → Authentication → Users → **Invite user** with the second
      address. The email arrives within a minute, from your own sender.
- [ ] The link opens "Welcome to Speisekammer" (Willkommen bei Speisekammer)
      and asks for a password, then shows the empty recipe list with **First steps**
      (Erste Schritte) open over it. Follow it once as a new person would. (If it opens the recipe list directly, tell Claude: the
      invitation link then arrives in a form the app does not recognise.)
- [ ] Sign out, sign in again with the password.
- [ ] On the sign-in screen: no "Sign up", and the line about Anthropic and
      Google with its link to `/about`.
- [ ] The app is in the phone's language. If an English iPhone shows German
      (or the other way round): Settings → General → Language shows "Your
      device reports: …". On the admin's iPhone the cause was iOS Settings →
      Apps → Safari → Language set to Deutsch.
- [ ] Magic Link with an address that has **no** account: an error about
      invitation only, and no new user in Supabase.
- [ ] "Forgot password?" sends a reset email, and its link opens "Set New
      Password".

**Recipes**

- [ ] Add a recipe from a link, one from a photo of a cookbook page, one from
      pasted text. Each gets tags and nutrition within about half a minute.
- [ ] Search: a half-typed word, two words, a word inside a longer word
      ("Suppe" for a "…suppe"), a tag.
- [ ] Search across languages: "eggs" finds a recipe with "Eier" (and the
      other way round) once the recipe has been tagged; "vegetarisch" finds
      the tag Vegetarian; a recipe with a stored translation is found by the
      translation's words.
- [ ] "What can I cook?" on the phone: tapping the field keeps the sheet
      sitting on the keyboard, the results fit the screen, and a recipe last
      read in another language is listed in that language.
- [ ] Settings → General → iPhone Shortcuts: make a key, tap **Add to
      Shortcuts** for both (In die Speisekammer (Foto), In die Speisekammer (Link)), paste the
      key when asked, send a photo from Photos and a page from Safari. The
      banner above the recipes announces them. The Safari one needs iOS Settings →
      Apps → Shortcuts → Advanced → *Allow Running Scripts* once.

**Cooking**

- [ ] Add the app to the Home Screen and open it from there.
- [ ] Open a recipe → Cook. Leave the phone alone for longer than its
      auto-lock time: **the screen stays on.** Check this in the installed app,
      not only in Safari. In Low Power Mode iOS may refuse; that is expected.
- [ ] Start a timer from a step, lock the phone by hand, unlock: the timer
      shows the right remaining time.

**Planning and shopping**

- [ ] Plan two meals for the next days. Shopping lists them at the top with
      a tick and their portions; **Create list** (Liste erstellen) makes the
      list from the ticked ones.
- [ ] Untick one meal or change its portions: the page says the meals have
      changed and offers **Update list** (Liste aktualisieren). Nothing
      changes until it is pressed.
- [ ] Add an item by hand ("Kaffee"), update the list again: the item is
      still there, under "Your items" (Deine Artikel).
- [ ] Tick an item off: it moves to Done at the bottom.

**Sharing and the rest**

- [ ] Send a recipe to the admin's address; accept it there (Inbox → Add to
      my recipes).
- [ ] Settings → Connections: invite the admin's address, accept it there
      (Inbox or Settings → Connections). Each now sees the other's recipes
      and cannot edit them. Disconnect again if that was only a test.
- [ ] Create a public link for a recipe and open it in a private window: the
      recipe shows, and nothing asks a stranger to create an account.
- [ ] Account list (the **You** tab on a phone, the avatar on a computer) →
      Send feedback. As the admin: Admin → Feedback shows it
      with a "1" on the tab; set it to Done.
- [ ] Account list → Delete account. In Supabase the user is gone, and so are
      their recipes and the feedback they sent.

## 6. Known and accepted for this round

- **No backups.** A free Supabase project has none, and pauses after a week
  without use. Account menu → Export recipes (JSON) gives each person a copy
  of their own recipes; photo files are not in it.
- **No total cost ceiling.** Each person has 100 AI calls a day. A monthly
  spend limit can be set in the Claude Console; when it is reached, calls fall
  back to Gemini.
- **Not checked on a real iPhone from the repository**, only in a desktop
  browser made to behave like one: the screen staying on in cook mode, no zoom
  when typing, pulling a sheet down to close it, and the bottom tabs reacting
  on the first tap, and a sheet sitting on the keyboard. The run-through above
  is their test.
- **Search words are written when a recipe is tagged.** Editing a recipe's
  ingredients later does not refresh them; its own text is always searched.
- **The first-steps guide has not been read by a real new person yet.** It
  opens once over an empty recipe list and is under the account list (First steps /
  Erste Schritte). Whether its wording is enough for the Shortcuts is what the
  first invited person will show.
- **No Impressum or privacy policy**, only the data note on `/about`. Both are
  due before sign-up is opened (`VITE_SIGNUP_OPEN=true`).

## Inviting one person

1. Parts 2 to 4 are done, and part 5 has been run once with a second address
   of your own. The invitation link is the first thing the person sees, and
   whether it opens the password form was not checkable from the repository.
2. Both Shortcuts are shared by iCloud link under their new names (part 2).
3. Supabase → Authentication → Users → **Invite user** with their address.
4. Tell them, in a message of your own: open the link on the iPhone in Safari
   and choose a password. The app then shows "First steps" (Erste Schritte)
   by itself: Home Screen, first recipe, the two Shortcuts.
5. Admin → Usage shows whether they opened the app; Admin → Feedback what they
   sent from "Send feedback".

## Opening sign-up later

1. Impressum and privacy policy are in the app.
2. Supabase: "Allow new users to sign up" on.
3. Vercel: `VITE_SIGNUP_OPEN=true` for Production, then redeploy (the value is
   compiled into the app).
