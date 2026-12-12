# Quire — product spec

Photos and words from people you know. Quire is a place to share photos and writing with your
friends, and with everyone when you want to. Every post has a title: sometimes a few photos from
a weekend, sometimes an essay thought about for weeks, and there is room for both. For each post
the writer decides whether it is for their friends or for everyone. There are no ads; the
Following feed shows the people you follow in the order they shared, and nothing is ranked by
what you did (Topics is ranked by one plain formula, the same for everyone). Location and
camera data leave a photo before it is uploaded. Quire will be paid for by people who want more
from it, never by ads. A person's place here is their **page** (in the interface; this document
also says "blog" where it describes how pages are built), with its posts, sections and links.
Underneath: a block editor, pages built for reading, and the ways people follow along (feeds,
topics, emails, notifications). This document describes behavior, not implementation.
Direction set 2026-11-09 (docs/decisions.md).

Status: **Built** (in the app today), **Next** (planned soon), **Later**.

**Hidden for now: Trending.** Topics, Explore and Stats are on; Trending is built but switched
off (`src/shared/lib/features.ts`; `FEATURE_<NAME>=on` or `off` overrides any of them for a
deployment). While hidden: no link or menu
leads to them, their pages answer 404 and the sitemap leaves them out; with Topics and Trending
off, home is the Following feed alone, and ⌘K does nothing. Hidden with them: topic labels on
posts and the topic picker when writing (Topics), the digest's Trending half (Trending), the
moderators' Ranking tab (both). Writers still see each post's views. Why, and when they come
back: docs/decisions.md. The sections below describe each as built.

**No ads, ever.** Quire shows no advertising anywhere: no ad slots, ad networks, sponsored
posts or promoted placements, on readers' pages or authors'.

## 1. Accounts

- **Built** Sign in with an emailed one-time code; no passwords. Google and Apple sign-in are
  ready but off until their keys are added (docs/sign-in-providers.md).
- **Built** First sign-in, nothing to skip: a handle (live availability check), a name, whether
  search engines may list the page (On unless they say otherwise), and "I'm at least 16 years
  old and accept the Terms and the Content rules", all required. 16 is the Terms' minimum; the
  database stamps when it was confirmed and which version of the Terms was accepted when, and
  won't release the temporary handle without either. Then two optional steps, each at its own
  address (`/welcome?step=…`, so a reload stays put) and each passed with one tap: first the
  person's own invite link, "Send this to the people you want here", with Share (where the
  browser has it), Copy and Later; then, while Topics is on, topics to follow (they fill the
  Topics feed, and can be followed later on Explore and topic pages), with Continue whether or
  not any are picked. Then on to where they were going (an inviter's page, when they came
  through one). When the
  Terms change, a bar on every page asks to accept the new version. Sign-ups are open since
  the public release: a code goes to any address, behind the bot check, and makes its account.
  An account whose code is never entered goes after a week. One switch closes them again
  (`INVITE_ONLY`, with sign-ups closed in Supabase): then a code goes only to an address that
  has an account, or to someone who came through a working invite link, whose account the app
  makes first; anyone else is told Quire is invite-only, the sign-in page says so, and without
  a working invite link the welcome step offers nothing but Sign out. An invite link (`/invite/<token>`) is one
  per account, with a random 128-bit token, good for 7 days and 20 joins; "New link" replaces
  it, which is how one is taken back. The database keeps a hash and an encrypted copy, never
  the token. Who invited whom is recorded on the profile. Until the welcome step is
  done, every page leads back to it
  (`/welcome`); the account's temporary handle has no page, and the database refuses
  publishing, comments, reactions, follows, recommendations and reports under it.
- **Built** Profile: avatar, handle (`@handle`), display name, about text, up to 5 links (set in Settings → Page). The
  handle can change once every 30 days; every handle the account ever used stays its own for as
  long as the account exists and redirects to the current one. When an account is deleted, all
  its handles rest for 30 days (their addresses say the account no longer exists), then anyone
  may take them.
- **Built** Interface language, per browser and per account (see §9).
- **Built** Download all your data as JSON; delete the account (comments others replied to
  stay, blank, under "Deleted account").
- **Next** Two-factor sign-in; linking several sign-in methods to one account.
- **Later** Several pages per account; members of a page who can post.

## 2. Pages

A person's place on Quire is their page: what the code and the database still call the blog
(`features/blog`, `blogPath`, `blog_posts`).

- **Built** Public page at `/@handle`, in two columns:
  - Sidebar (300px, spacing rather than dividers): avatar, name, handle, Follow, the email
    "…" menu (report, block), about text, links (each a short address, `instagram.com/mira`,
    with one link icon; no logos), counters
    (Followers, Following, Posts), the page menu, and the RSS link. The writer sees it as
    readers do: new posts start from the header. On a phone it sits above the posts, kept
    short: the name beside the avatar and the page menu on one line.
  - Main column: tabs **Posts**, **Recommended** (`/@handle/recommended`, posts by others the
    writer recommended, each with their note but no "Recommended by", since whose page it is
    says that; a note is shown as the writer's, with the post in a card under it; on every page,
    with "Nothing recommended yet." while empty) and, for the writer
    alone, **Drafts**
    (`/@handle/my/drafts`: anything scheduled or hidden by moderators at the top, then the
    drafts; each card shows a pen or a camera). Posts has search within the page and the posts
    (pinned ones first, newest first).
- **Built** Section menu: "All posts" and the sections (up to 10), in a menu at the start of
  Posts' search field (phone and desktop alike), so a page with many sections looks no busier
  than one with none; a page without sections shows the search field alone. Each choice shows
  on its right how many posts it lists for the viewer (Friends ones included for friends, so it
  can be more than the public count under the bio); the one shown is filled. Picking one opens
  its address and keeps the search; searching searches the section shown. Links elsewhere sit
  under the bio. Settings → Page manages sections and links the same way: a row each with ×, a
  field and Add below, every change saved at once.
- **Built** Quire's own account (@quire, with an Official mark): every account follows it from
  the moment it picks a handle, and may unfollow. Its posts reach the feed and the bell, never
  email or browser notifications. It can't be befriended and is never suggested; handles that
  could pass for it (anything starting with "quire", or a word in it starting so) are reserved.
  Made from the dashboard (`make_official`, docs/deploying.md §9).
- **Built** Dates and times in the reader's own time zone: the browser reports it (a cookie;
  the first page of a first visit uses the host's guess from where the request came from).
  "Today" and "Yesterday", times under posts, a scheduled post's time, same-day notification
  groups and the Stats periods all follow it. Views stay counted by UTC day.
- **Built** About (`/about`, linked from the header signed out and the menu signed in): the
  headline, lead and Start writing beside two posts stacked askew (for everyone on top, for
  friends beneath) that fan apart left and right when tapped (never pushing the page), nudging now
  and then until they are. Then each
  part as a row, its title on the left and its words on the right, space alone between them (one
  column on phones): Two
  sides of you, What we promise (name what you share, friends are friends, your feed is in
  order, no ads, your photos keep their secrets, no videos, no AI, your words stay yours), Made
  for photos and words, How Quire pays for itself, Who makes it. In all six languages. The
  headline is the direction's first line, "Photos and words from people you know."; the site's
  description (metadata, the installed app) is its one sentence.
- **Built** Terms, Privacy and Content rules (`/terms`, `/privacy`, `/rules`), in English,
  linked from sign-in ("By continuing, you accept…"), About and the menu. In force from
  2026-10-26; the operator's details live in one file, and one not yet known is left out.
- **Built** Sections (`/@handle/s/section`): up to 10; a post can be in several. A section can
  be Friends-only (a lock in Settings and in the section menu): it shows, and opens, only for the writer
  and their friends. It may hold public posts and Friends posts alike; a public post in it stays
  public everywhere else. Nobody else sees the section's name.
- **Built** Up to three pinned posts per page, each with an optional color mark. Pinning a fourth
  unpins the one pinned longest ago (the database keeps the order and the limit).
- **Built** Page-wide switch: show sections in the section menu. Every post shows its author at the top.
  Comments and reactions are each post's own, chosen when publishing: on for every new post,
  off for any post the writer turns them off on.
- **Built** Followers and following in a dialog over the page (the counters open it;
  `/@handle/followers` and `/@handle/following` too): a tab each, and a search by name or handle.
  On your own lists your friends come first
  (marked, for you alone), then mutual follows, then everyone else, newest first; on someone
  else's, the people you follow come first. The tabs are the dialog's header. Under each name, one
  tag at most: a blue "Friend" (your own lists only), else "Follows you" (not on your own
  Followers, where everyone does).
- **Built** Private follow lists: Settings → Privacy → "Show who follows me and whom I follow"
  (On by default). Off, others see the counts but can't open the lists; the database holds to
  it (the follows themselves too). It hides your own lists only: someone who follows you and
  keeps theirs open still shows it on theirs.
- **Built** An RSS feed (`/@handle/rss`).
- **Built** Import, on its own page (`/import`, linked from Settings → Page), in four steps:
  the platform; getting the posts (Substack's and Medium's export .zip, read in the browser, so
  only the chosen posts are sent; links for Telegraph and Teletype, up to 20); choosing which
  (published ones chosen to start with, drafts to add, ones already imported can't be chosen);
  then importing one by one with progress, a result per post, and a way to stop. Everything
  arrives as a draft with its images copied over; up to 200 a day. Medium replies are left
  out.
- **Later** Custom domains, then analytics IDs for them.

## 3. Posts

- **Built** URL `/@handle/<slug>`: a short random slug. A long post's can be edited in the
  publish panel, with a live availability check; short posts and photo posts keep theirs (one
  thing fewer to decide).
- **Built** States: **Draft** (not published yet; only the author), **Published**, **Scheduled**
  (goes out at a chosen time). Publishing publishes, now or later: there is no publishing "as a
  draft", and a published post doesn't go back to drafts (a scheduled one can, from the publish
  panel).
- **Built** Audience, chosen in the publish panel (and changed with Update): **Public** or
  **Friends**. Friends are mutual: "Add friend" on someone's page sends them a request (and
  follows them; the button then reads Requested, and takes it back). They accept or decline with
  text buttons under the notification, or in a box under the buttons on your page (a blue line, then Decline and Accept). Accepting
  makes you friends both ways, each on the other's list, following each other (it follows back
  if needed); the notification then reads "You and … are now friends", with nothing to press.
  Declining is quiet: the request simply goes, and the asker isn't told. One action, one entry:
  the follow that comes with asking or accepting has no notification of its own. While friends,
  the page shows a single Friends button instead of Follow; it asks before removing, which ends
  it on both sides, quietly, and both keep following. Unfollowing, or a block, ends it too.
  Follows are just news in the bell, without buttons. On a page, Follow and Add friend share one
  row (the "…" menu sits by the avatar). Nobody but the two of you ever learns you're friends.
- **Built** Invite links: `/@you/invite`, from "Invite friends" in the account pop-up, on your
  own page (where Follow is on others') and in an empty home feed, to copy or share. The page
  shows who invites and what joining does; signed in already, it's their page. Someone who joins
  through it follows you and sends you a friend request as their account is set up (the welcome
  step says so), and lands on your page; the request reads "… joined with your invite and wants
  to be friends", and you accept or decline as with any other. The link grants nothing by itself,
  so it's one permanent address that can go anywhere. Only an account in its first day can ask
  this way; blocks and suspensions still apply.
- **Built** A Friends post reaches only people on the list: in Following and on the page,
  marked "Friends". Never in Topics, Trending, search, RSS, the sitemap, link previews,
  recommendations or suggestions. Notifications, emails and pushes go only to friends; comments
  and reactions are visible only to people who can see the post; moderators see one only after
  it's reported. Its photos live in a private bucket (uploaded straight there when the post is
  for friends, or as a draft starts there; moved there otherwise), and only people who can see
  the post get them: pages give them links of their own straight to storage, made for that
  post's own writer's files and good for two hours (a forwarded photo link stops working
  then), and `/media/…` checks the same before redirecting to one. Photos in public posts
  come from the public CDN. In emails, a Friends post's photos don't show (mail apps have no
  session).
- **Built** One check decides who sees a post: `can_view_post(post, viewer)` in the database.
  Every policy, feed, page and email goes through it or through `post_is_listed` (live and
  public), and `supabase/tests/database/03_friends_posts.test.sql` checks every surface.
- **Built** Autosave about a second after typing stops. Editing a live post works on a private
  copy until the author presses Update. Editing the same post in two places is detected and
  autosave pauses rather than overwrite.
- **Built** Editor top bar, icons only, as wide as the post's column: the formatting (bold, italic,
  underline, strike, code, link; in essays also heading, subheading, alignment, callouts, an image,
  block links; typography cleanup) on the left, preview, delete and publish on the right. On phones
  the formatting moves to a floating capsule at the bottom, like the bottom nav and in its place,
  with thumb-sized buttons: one row that scrolls sideways and sits just above the keyboard while
  it's up; the page doesn't bounce when pulled past its ends while writing; scrolling down slides the header and the
  top bar up and the formatting bar down, together, and scrolling up brings them back (the
  formatting stays while typing). What's on (bold, a link…) is filled in the accent's soft color.
  Saving, saved, uploading and the like show quietly beside the writer's name;
  nothing labels a draft as one.
- **Built** Publish panel, one column: who can see it (Public or Friends) as a pair side by side,
  a new post starting on what the last one of its kind (photos, writing) went out to, Public the
  first time (remembered per device, on publishing; a post that's out keeps its own);
  the link, feed preview (image and description) and social preview (image, title, description),
  only for long posts (a photo post or a short one is shown whole); up to three topics, in
  alphabetical order; sections as a list (create inline); "Pin to the top of your page" (On |
  Off; no separate heading to say "pin" twice); comments and reactions side by side. When it
  goes out is at the bottom, beside the button: **Schedule** on the left, **Publish now** on the
  right. Schedule opens a sheet rising from the bottom of the panel, the settings faded behind
  it: This evening (until 18:00), Tomorrow morning, Monday morning, or any day on Quire's own
  calendar (weeks from Monday, days gone by greyed out) and a time stepped by the hour or five
  minutes, all in the writer's own time zone. The chosen time then shows on that button and the main one becomes Schedule; from
  the picker a scheduled post can publish now instead or go back to drafts. A post that's
  already out has only Update. Share buttons (on public posts) and related posts
  are always there. Cmd/Ctrl+Enter confirms.
- **Built** Dialogs and the header panels keep the page behind them still: it doesn't scroll.
- **Built** Preview a post as readers will see it (only its author can open the preview);
  delete with confirmation. Drafts aren't shared by link: nothing unpublished is readable by
  anyone else.

## 3a. Messages

- **Built** Direct messages, between friends only (`/messages`): a **Message** button sits
  beside Friends on a friend's page, and opens the conversation (`/messages/<handle>`).
  Strangers can't start one, which keeps spam out. Plain text, up to 2,000 characters, with
  web addresses clickable and nothing else: no formatting, media, edits, reactions, read
  receipts or typing indicator. Nothing arrives live: the thread looks for new messages every
  half minute, when the tab comes back and after each send; the list every minute. Only the
  two people see a conversation, and the database holds to it. A dot by Messages (the left
  menu, the bottom pill, the account pop-up) says something is unread. A new message brings a
  push ("Mira sent you a message", never the words; on by default, a kind to untick like any
  other) and, for those who turn it on in Settings → Notifications, an email: one notice per
  conversation while it stays unread, the next only once it has been opened; the email waits a
  quarter of an hour (time to read it in the app) and comes at most once an hour. Nothing in
  the bell: the dot is the bell's job for messages.
- **Built** The thread: theirs on the left, yours on the right, days marked between, grown up
  from the bottom like any chat, with the composer floating over it: a capsule for the
  words and a round button beside it (filled with the accent once there's something to send),
  where the pill would be, and above the keyboard on a phone, which keeps the newest messages
  in view. Enter sends with a keyboard and mouse (Shift+Enter breaks the line); on a phone Enter
  breaks the line and the button sends, and the keyboard stays up. Tapping a message shows when
  it was sent, Reply and, on one of theirs, Report. A reply quotes what it answers, inside its
  bubble (who wrote it and its first lines); tapping the quote scrolls to that message and marks
  it for a moment. Pulling a bubble to the left with a finger replies to it too; while
  answering, the line answered sits above the field, with × to let it go. "Earlier messages" at the top loads fifty more and
  keeps the place.
- **Built** Wide screens (1025px and up) show Messages in two panes, as messengers do: the
  conversations down the left, the open one beside them and marked in the list, and "Choose a
  conversation" there until one is picked. Phones keep one at a time: the list, then the
  conversation with a way back.
- **Built** Ending it: removing a friend, unfollowing or a block ends the friendship, and with
  it the sending ("You and … aren't friends anymore"); the history stays for both. Someone who
  blocked the other doesn't see the thread while the block stands (it comes back on
  unblocking); the blocked person keeps it, is told only that they aren't friends, and can't
  write. Deleting an account takes its conversations with it, on both sides. Conversations are
  in the data export.
- **Built** Report a message (from the thread); blocking is on their page, which the name at
  the top of the thread opens (nothing else about a person is in the thread).
  A report shows moderators that one message and its sender, never the rest of the thread;
  they can remove it, with a statement of reasons to the sender, and restore it. Suspended
  accounts can read but not write. Messages are rate-limited like comments (30 an hour for
  accounts under a day old, 300 otherwise).
- **Later** Live delivery, photos.

## 4. Article page

- **Built** Author line with Follow (or Edit for the owner), date, reading time, "Updated"
  date after edits, title, body, topics.
- **Built** Stats line: handle · date and time · views (the author only) · reactions ·
  recommendations · replies, each only when there are any.
- **Built** Share, which opens the device's own share sheet (where there is none, it copies the
  link), and Recommend (public posts only), optionally with a note. In followers' Following feed the
  post appears once, "Recommended by Kyle and Anna", however many recommend it, and moves up when
  someone does. With a note, the card leads with the recommender's avatar and note, and the post
  sits in a bordered card under it. Readers can turn recommendations off (Settings → Notifications → In Quire; on by
  default).
- **Built** Reactions: 👍 and ❤️ under every post, and a picker with twelve feelings and thirteen
  for fun, each named (on hover and in search); nothing negative. Each reader can add several.
  The same, smaller, at the foot of every card in the feeds and on pages (a count beside each
  once there is one), so a post is reacted to where it's seen. A double tap on a post's photos
  sends 👍, on a card or the post page, with a 👍 that swells and fades over the photo; never ❤️
  (a heart says more than a like, so it's chosen, not tapped), and a second double tap doesn't
  take it back. Signed out, a double tap does nothing.
- **Built** Comments: sort by date or likes, one level of replies, likes, edit and delete,
  @mentions (kept by account: they show the person's current handle, and read "deleted account"
  once it's gone), report and block, and a link anchor per comment (`#c_<id>`).
- **Built** Mentioning: typing @ in the comment box opens a list of people (arrows and Enter or
  Tab to pick, Escape to close): your friends first (marked Friend, for you alone), then people
  you follow, then the post's author and the people commenting on it, then anyone whose handle or
  name starts with what's typed. A handle that will count (one of the first five, and someone's)
  gets a soft mark in the box. On a Friends post, people who can't see it are offered all the
  same (leaving them out would show who the author's friends are); they just aren't notified.
  Whether a mention notifies is the mentioned person's choice: Settings → Privacy → "Who can
  mention me", Everyone, People I follow (the default; friends always are) or Nobody. It changes
  nothing in the comment, which shows the mention as a link either way.
- **Built** "Read next": related posts.
- **Built** Views: one per reader per post per day (signed-out readers counted by a keyed
  hash, never stored in clear). A view that reached the end of the post, after about half the
  time it takes to read, also counts as a read (same row, same privacy); reads weigh more than
  views in the ranked feeds. After 90 days a view no longer says who (the key becomes a random
  one); after 400 days the row goes. Counts and totals stay.
- **Built** Embeds (YouTube, Vimeo, X, Telegram, Spotify) load only when tapped: until then a
  placeholder names the provider and says what loading sends them.

## 5. Editor

- **Built** Full-page editor: author line, title, then blocks. A toolbar for bold, italic,
  underline, strikethrough, inline code, link, alignment, callout color, a link to the
  current block, and typography cleanup.
- **Built** Slash menu (`/`), with an icon per block and search in English and the writer's
  language: heading, subheading, bulleted and numbered lists, quote, callout, divider, image,
  code, embed (YouTube, Vimeo, X, Telegram, Spotify) and table of contents. The three blocks
  used most on this device come first.
- **Built** Images by upload, paste or drop, with caption and alt text. They're scaled to at
  most 2048px and re-encoded in the browser before upload, which also strips camera metadata
  (including location); an image the browser can't redraw is refused, never uploaded as is.
  It's shrunk in halves at high quality (one jump down leaves edges jagged), and drawn in
  Display P3 where the browser can and the file then carries its color profile, so a phone's
  deepest colors aren't flattened to sRGB. Photos get 640px and 1280px copies too, and pages
  pick the right one (`srcset`), with the size known up front so nothing jumps while loading;
  and a 10px copy stored with the photo, painted blurred in its place until it arrives. HEIC (iPhone) photos work where the
  browser can read them (Safari); elsewhere a message says to save them as JPEG. An upload that
  can't get through gives up after 20 seconds plus a second per 100 KB, says to check the
  connection, and leaves the photo out.
- **Built** Two kinds of post, chosen at the start and never changed: the pen starts an essay,
  the camera a photo post. The camera opens the photo picker first and lands in the new photo
  post with the photos already showing, each with a spinner until it's uploaded, so the title and
  description can be written meanwhile (canceling changes nothing; `/write/photos` opens one
  directly). Both start like a note: a title (required, but a label more than a headline), then
  the text. While they're empty, playful placeholders suggest a way in, a different one each
  visit: ten example titles ("Name it, like “The cat has opinions”"), ten opening lines for an
  essay ("The blank page is bluffing. Say anything."), six for a photo post's description
  ("Caption it like a postcard home"). The type is stored when the post is created, and the
  database refuses content that doesn't fit it (a gallery in an essay, images in a photo post's
  text). In the writer's Drafts tab a pen or a camera shows which kind each post is.
- **Built** An essay's images sit in its text (the image button, the `/` menu, paste or drop).
- **Built** A photo post's photos are a gallery block at the start of the post, the text below
  their description, with bold, italic, links and lists (the `/` menu offers only lists; images
  pasted or dropped into it join the photos). Read as a carousel right in the feed: the title,
  the photos side by side (swipe, scroll, arrows on hover, arrow keys; a "2/5" counter and
  dots), the description (its first three lines, line breaks kept) with "more" to open it in place. A tap on a photo does nothing (no
  full-screen viewer), a double tap likes it (§4); the title opens the post. Once the first
  photo is in, the next is fetched, so a swipe finds it there. All photos share one frame: as
  wide as the column, or narrower (centered) where that would make it taller than 70% of the
  screen (75% on phones, which have the height to spare). Its shape is the writer's choice for
  the post: **Original**, the first photo's shape kept between 4:5 and 2:1 (reordering the
  photos reshapes it), where every photo shows whole and one of another shape has the space
  beside it filled with the colors of its own edges; or **4:5** or **1:1**, which every photo
  fills, cropped where the writer placed it. Up to 20 photos, each with alt text.
- **Built** The photo composer shows that same frame, so its height holds while moving between
  photos and it's plain that the first photo sets the shape; the photos swipe sideways in it, as
  for readers, and one picked in the strip slides in. Moving a photo with the arrows leaves it in
  view and slides its thumbnail to the new place. Along the photo's bottom edge: a
  "1/3" counter on the left; move left, move right and delete as icons on the right. At its
  top left, the frame for the post: Original, 4:5, 1:1. With 4:5 or 1:1, "Choose what shows"
  (beside delete) stops the swiping and lets the photo in view be dragged (or moved with the
  arrow keys) to the part that fills the frame; Done, Enter or Escape ends it. Below, all
  the photos as a strip to pick from and reorder by dragging. Alt text is the last group of the
  publish panel, folded away: each photo with a field beside it.
- **Built** A photo post needs a title and a photo to go out (the database checks it too); words
  under the photos are optional, and nothing counts them.
- **Built** Short text posts (no headings, images or embeds; about a minute to read) show whole
  in feeds; longer ones show their opening.
- **Built** Typography cleanup: quotes, dashes, ellipses and non-breaking spaces, for Russian
  and English.
- **Next** More embeds (Instagram, Figma, CodePen, GitHub Gist, SoundCloud, Apple Podcasts).

## 6. Discovery

- **Built** Signed out, home (`/`) leads to About while Trending is hidden (or Quire is
  invite-only): without Trending, both feeds would only ask to sign in. With Trending on, the
  feed below is a visitor's home.
- **Built** Home feed with three tabs: **Following** (posts from people you follow, newest
  first), **Topics** (one feed of every topic you follow, ranked by engagement and freshness,
  each card naming its topic), and **Trending** (the formula alone, the same for everyone:
  interest over age, where interest is views and reads with diminishing returns plus 2 per
  person reacting, 4 per person commenting, 5 per person recommending; a ten-minute essay fades
  half as fast as a note; a writer's second post counts half, the third a quarter).
  Moderators see each score in its parts and can take a post out of Trending and Topics
  quietly, logged, the post staying everywhere else. Signed out, Trending
  leads and the other two ask to sign in.
- **Built** Home: the feed in the middle, centered at every width. Beside it on wide screens,
  signed in, only what the reader chose: **Read later**, the five posts that have waited there
  longest (each in its own frame: writer, date, minutes to read), and **Continue writing**, the
  writer's three latest drafts, one row each (a pen or a camera for the type, and the title).
  Each only when there is something. Signed out, People you might like on the right, and in the left column (where the menu is once
  signed in) the busiest eight topics as a list, each with how many posts it had this week.
- **Built** Explore (`/explore`): search at the top (posts by their words, pages by name;
  results follow the words as they're typed, Posts and Pages as tabs), and until something is
  typed, "People you might like" and then every topic (with Follow). ⌘K opens it from anywhere (or focuses its
  field); `/search?q=` and `/topics` lead there. The field is ready to type into on arrival on
  wide screens only; on phones and tablets it waits for a tap.
- **Built** Topics: a fixed list of 24 curated by Quire, named in every interface language
  and always listed in alphabetical order of those names (addresses stay English,
  `/topics/tech`); topic pages (`/topics/<slug>`) with Top and Latest; follow topics.
- **Built** "People you might like", suggestions with reasons: on Explore, beside the feed signed out,
  and in the Following feed while it's empty. Signed in, home is otherwise only your feed.
- **Built** Read later: a private reading list (`/saved`). "Read later" under any post you can
  read, link-only ones included, and as a bookmark at the end of every card (one tap, without
  opening the post; signed out, it leads to signing in); posts that go back to drafts or are
  removed drop out.

- **Built** Feed cards carry no reading time (that's on the post page) and never show a "0":
  comments only when there are any, and the reactions (§4) with a count beside each only once
  it has one. Views are private to the author: only they
  see them, on their cards, post pages and stats.

## 7. Notifications and email

- **Built** In-app notifications: follows, comments, replies, mentions, new posts from
  people you follow, recommendations, reactions, comment likes, and notices from moderators. A bell with an unread dot and a panel, the only place for them: no separate page; `/notifications` (where emails and the app shortcut point) opens the panel. Kept for 30 days, notices from moderators for a year. Reactions, comment likes, reposts and follows of
  the same thing on the same day make one entry ("Anna, Ben and 3 others reacted to …"). Tabs:
  All, Comments (with replies and mentions), Reactions, Followers. Reactions and comment likes
  don't count towards the bell's number.
- **Built** Browser notifications (Web Push) on any device where they're switched on, with a
  choice of kinds; moderation notices always come through. See docs/push.md. Soon after signing
  in on a device, Quire asks once, in its own card ("Turn on push notifications on this
  device?", Not now | Turn on, half and half); only Turn on makes the browser ask. Not where push
  can't work, once the browser has an answer, or while writing. "Push notifications on this
  device" in Settings → Notifications switches it later.
- **Built** Settings → Notifications is a table: each kind of event down the side, Email and
  Push across (email only where one exists: comments and replies, mentions, new posts).
- **Built** Email (docs/email.md):
  - **New posts**: one email per post from people you follow, when it goes live. On for new
    accounts; switched off in Settings (for everyone at once: following someone means their
    posts by email, as long as new-post emails are on).
    At most ten a day; the rest wait for the digest.
  - **Weekly digest**, every Monday: new posts from people you follow, and/or the week's trending
    posts. Off by default; either or both can be switched on.
  - **Accounts only**: nothing is offered by email to readers without an account (there was
    a subscribe box on every page; it's gone, docs/decisions.md). They have RSS. An account
    gets email once it has finished signing up (left its temporary handle), and until then
    nobody else can see it. The sign-in form carries a bot check (Cloudflare Turnstile,
    invisible to most people) for Supabase, which can demand it for sending codes; it's off
    until it has keys.
  - **Replies by email**: once a day, comments, replies and mentions not read in the app.
  - Every email says why it came and has a one-click unsubscribe. Failed sends are retried.
    Emails are in the recipient's language.

## 8. Writers' stats

- **Built** `/stats`: views, followers (and new ones), reactions, comments and
  recommendations over 7 days, 30 days, 90 days or 12 months, compared with the period before;
  views per day as a chart; **where readers came from** (Quire, direct, email, search engines,
  social, other sites); and every post with its views in the period and all time, reactions,
  comments and recommendations. Engagement counts other people only.
- **Next** Per-post pages, email open counts.

## 9. Languages

- **Built** The whole interface in English, Russian, German, French, Italian and Spanish:
  pages, buttons, error messages from the server, browser notifications and emails.
- **Built** Signed in, the language is chosen in Settings → Appearance; it's saved to the account,
  follows it to other devices, and is the language of their emails and pushes. Otherwise (and
  signed out) Quire follows the browser's language, else English.
- Posts are always shown in the language they were written in. See docs/languages.md.
- **Built** The legal pages (Terms, Privacy, Content rules, Impressum) in English and German;
  the other interface languages read the English, with a note. A contact form (`/contact`)
  beside the Impressum's email: the message goes to that mailbox as an email, nothing is
  stored; a hidden field, a rate limit and the bot check keep scripts out.

## 10. Moderation and safety

- **Built** Report posts, comments, pages and messages, for one of the Content rules' reasons; "illegal
  content" needs a few words on why and a good-faith confirmation (DSA Art. 16). Reporters are
  told the outcome: acted on, or found in order. Block people (they can't follow you, comment on
  or react to your posts, or reply to your comments anywhere; they drop out of your trending
  and search, and their comments elsewhere are collapsed for you). Settings → Privacy says what
  a block does and has a button, with how many, that opens the blocked accounts in a pop-up;
  Unblock there turns into Undo until the pop-up closes.
- **Built** Moderators: a queue of reports, hide and restore posts, comments and messages, suspend and
  lift accounts (for a time or until lifted), and a log of every decision. Hiding, removing and
  suspending name the rule broken and need a reason; the person gets both and how to appeal
  (DSA Art. 17). Posts are hidden automatically after several reports from established
  accounts, pending review.
- **Built** Rate limits on posting, commenting, following and reporting. See
  docs/moderation.md.
- **Built** An automatic link check, by fixed rules and no AI: links in posts, comments and
  profiles against moderators' blocklist of sites (a Blocked sites tab) and Google Web Risk;
  short links from accounts under two days old, any link in their comments, and a site linked in
  more than three comments a day. A post or comment that fails is hidden until a moderator looks
  (the writer is told the site and that it was automatic); a profile goes to the queue. Posts
  from accounts under three days old stay out of Explore, Topics and Trending. Direct messages
  aren't checked. See docs/moderation.md.

- **Built** AI crawlers (training and AI search: GPTBot, ClaudeBot, PerplexityBot, CCBot and
  others) are refused on every page: robots.txt asks them to stay out and the middleware
  answers 403. Fetches a person asks for in the moment (ChatGPT-User, Claude-User) are allowed.
- **Built** One setting per writer, chosen on the welcome step and kept in Settings → Privacy →
  Visibility: "Show my page in search engines" (On by default). Off: `noindex` on the page, its sections and
  posts, and out of the sitemap.

## 10a. Navigation

- **Built** Header, everywhere: the wordmark (home), New post, New photo post, Notifications, the
  account button. No search button: search is on Explore.
- **Built** Legal pages: Terms, Privacy, Content rules and the Impressum (`/impressum`: name,
  postal address and email of who runs Quire, per § 5 DDG; the address once filled in), linked to
  each other and from the About page, the side menu's footer and the foot of Settings, with About
  Quire (the account pop-up leads to Settings, so a signed-in reader is two taps from them on any
  page, on a phone too).
- **Built** Left sidebar on the home page (desktop): Explore, My page, Drafts, Read later,
  Messages (with a dot for new ones), Stats, with About at the bottom. What you use while reading; nothing the header already has.
- **Built** On phones and tablets (below 1025px), a floating pill at the bottom with what's
  used most: Home, Explore, Messages (with a dot for new ones), My page (Drafts is a tab of it);
  three, without Explore, while Explore is hidden. The current
  place sits on a capsule that slides from one to the next; My page stays lit on any part of your
  page. Scrolling down shrinks it to its icons, scrolling up or changing page brings the labels
  back, all on springs (instant under "reduce motion"). It keeps its place during page transitions.
  Not while writing, nor on the welcome step, nor in a conversation (the composer sits there),
  and it steps aside while a text field has focus (the keyboard is up). (From Ritus.)
- **Built** Account pop-up: the person (a link to their page), Read later and Stats (phones only;
  desktop has them in the sidebar), Settings, Moderation for moderators, Send feedback, Sign out. Send feedback
  opens Sentry's feedback form in Quire's colors and language: a message and an optional
  screenshot (no name or email fields; the account ID and language go with it). Only there once
  Sentry has a key.
- **Built** Settings in sections, each at its own address: Profile, Page, Notifications,
  Privacy, Appearance, Account (`/settings/<section>`). A side menu on desktop; on phones,
  `/settings` is the list. Every on/off setting is a row, what it is and what it means on the
  left and an **On | Off** pair on the right, rows grouped in a card; they save as soon as
  they're changed. Choices among more (theme, language) take the full width. The email and push
  grid in Notifications stays a table of boxes.

## 11. App

- **Built** Installable (PWA) with its own icon, an offline page, and push notifications.
  "Install Quire" closes the Settings menu (and the phones' Settings list): not a page, it opens
  the browser's install dialog, or shows the steps on an iPhone (Share, Add to Home Screen) and
  in Safari on a Mac (File, Add to Dock); it isn't there once installed or where a browser can't
  install. On phones, from the third visit, a card asks once: "Install Quire on this device?",
  Not now | Install, never on the visit the push card showed.
- **Built** Themes: system, light and dark, chosen in Settings → Appearance.
- **Built** Motion that respects "reduce motion": panels, dialogs and menus animate in and out;
  pages fade across (the header stays still); a tab's content fades and its underline slides;
  posts added by "load more" fade in. Page changes use the browser's View Transitions (React's
  ViewTransition, behind Next.js's experimental flag); browsers without them simply switch.

## 12. Monetisation

- **Later** Quire Pro, a paid plan for writers that extends what they can do with their own
  page (custom domain, appearance, series, full stats history) and never buys reach or
  visibility. Drafted in docs/pro.md.
- **Later** A wallet: readers tip authors, authors see their balance and withdraw to a bank
  account; then paid subscriptions. This needs a marketplace payment provider (for example
  Stripe Connect), identity checks and payouts, so it is a separate phase. Until then nothing
  in the interface mentions it.

## 13. Look and feel

- Fraunces for the wordmark, page and post titles, and headings; Literata Light for reading text
  (posts, excerpts, comments; Latin and Cyrillic); the device's system font, a touch
  bolder than regular, for everything else (menus, buttons, forms, settings).
- Reading column about 700px wide; generous type and line height.
- Page widths: every page takes one of five, by the kind of content it holds (Tailwind
  `max-w-*`, set in `tailwind.config.js`), so moving between pages of one kind nothing jumps:
  - `narrow`, 400px: one task in the middle of the screen (sign-in, welcome, an invite,
    unsubscribe, offline, errors).
  - `feed`, 600px: a column of posts or people, with a hairline either side from 721px (Home's
    middle, Read later, Explore, a topic, the conversations on Messages).
  - `column`, 732px (700px of text): reading and writing (a post, the editor, its preview), the
    legal pages and Contact, and the single-column tools (Import, Moderation).
  - `wide`, 960px: a page with a column at its side, or a dashboard (a writer's page,
    Settings, Stats, About).
  - `shell`, 1280px: the header's row, Home's three columns and Messages' two panes.
    A page with a title starts it 48px below the header on a tablet or computer; the post page
    and the editor keep their own 56px.
- Accent color: Oxblood, for links, primary buttons, active tabs, the Friend label, focus and
  "you engaged with this". Light: `#6e2a33`, white labels, soft `#f1e3e5`. Dark: text `#d9909b`
  (oxblood itself is unreadable as text there), buttons a deep `#7a2e38` with white labels, soft
  `#33201f`. Tokens in `src/app/globals.css` (and Tailwind's `accent`, `accent-fill`,
  `on-accent`, `accent-soft`). Light pages are a warm off-white `#fbf9f5`.
- Errors and destructive actions: an orange-red (`danger`, light `#c93d14`, dark `#ff7a4d`),
  with filled buttons in a muted, darker one (`danger-fill`, light `#a8452c`, dark `#8c3b26`,
  white labels) so a Delete button doesn't glare, always with an icon (errors a circled "!", actions their own: trash, ban, hide…). Unread
  dots and badges are neutral: nothing in Quire is urgent.
- Lucide icons, and Quire's own dropdowns rather than the browser's.
- Quire's own name and wordmark (quire.blog). No logos, illustrations or copy from other
  products.
