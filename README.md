# Canvas

A calm, minimal whiteboard for sketching, writing and simple shapes. It works with a mouse, a trackpad, touch, and Apple Pencil. You don't need an account.

## What it does

- **Toolbar (FigJam-style groups):** Move (Select / Hand), Draw (Pen / Highlighter / Eraser), Shapes (Rectangle / Ellipse / Arrow / Line), Sticky note, Text, and **+** (Image / Link / Colour). A group shows the tool used last; tap it again, or press and hold, to pick another. The style bar is compact too: colour, stroke, fill and text size each open a small menu, and **⋯** holds duplicate and layer order — everything fits on an iPhone.
- **Pen** is pressure-sensitive and smoothed even for fast strokes; the **Highlighter** draws wide, translucent ink.
- **Sticky notes:** tap to place and start typing. Text wraps and shrinks to fit; 8 paper colours. Notes made by just typing (N, type, Esc, N…) go in rows, in the order written, and the view follows when a row runs off the screen (`createTypedSticky` in `src/actions.ts`).
- **Labels in shapes and on arrows:** double-click (or double-tap, or press Enter on) a rectangle or ellipse to type inside it, or an arrow or line to write a short label on its middle (the line makes room for it; a label longer than its line sits just above it). Line labels are laid out in `lineLabelLayout` (`src/layout.ts`).
- **Flowcharts and mind maps by typing:** Tab on a sticky note starts the next note beside it, joined by a soft line; Tab on a shape starts the next shape of the same kind, joined by an arrow (`nextNote` in `src/actions.ts`).
- **Connected arrows:** start or end an arrow on a shape, sticky, image or text and it attaches; move the shape and the arrow follows.
- **Images:** paste, drag in (also straight from other websites), or pick from Photos/Files (**+** or I). Images are resized and stored separately so boards stay quick to sync. New items find free space instead of landing on top of each other.
- **Moodboards:** paste or drop a web address to get a **link card** with the page's preview image, title and site (YouTube and Vimeo included); double-click or tap it to open the page. Add **colour swatches** with their hex code from **+ → Colour**, or select a photo and tap **Palette** to pull its main colours out as swatches. Double-click an image to **crop** it (the original is kept, so you can always widen the crop again). Select a few things and tap **Tidy up** to arrange them into neat masonry columns (several images added at once arrive tidied).
- **Auto alignment:** while moving, resizing or drawing, objects snap to the edges and centres of nearby objects (pink guide lines) and to equal spacing with their neighbours (pink markers showing the gap). Optional **Snap to grid** works in multiples of 8 (8 px steps at 100%, 16 or 24 when zoomed out; the dots show 24, 16 or 8 px depending on zoom), and arrow keys nudge by 8. Both are switches in the board menu, and holding ⌘/Ctrl places something freely. With 2+ items selected, **Align** lines them up (left / centre / right / top / middle / bottom) or spaces them evenly.
- **Style:** 8 colors (Apple system palette), 3 stroke weights, outline/tint/solid fill and 4 text sizes. When something is selected, a style bar appears above the toolbar.
- **Editing:** move, resize (Shift keeps proportions), duplicate (⌘D or Alt-drag), copy/paste, layer order, undo/redo and arrow-key nudging. **Group** with ⌘G (⇧⌘G to ungroup): a click selects the whole group, a double-click picks one item inside.
- **iPad + Apple Pencil:** hold the Pencil still on the board for a moment to open the **Pencil menu** at its tip: a ring of six (pen, highlighter, eraser, select, undo, colour). Flick toward one and lift (picked by direction, like Procreate's QuickMenu); the colours fan out beyond the colour segment only when you move onto it. Or lift and tap (`src/pencilMenu.ts`). Safari doesn't expose the Pencil Pro squeeze or the double-tap to web pages, so it's a press-and-hold. Pressure-sensitive ink. The Pencil always draws, even with Select picked (a tap with it selects; dragging a selection moves it). Once the Pencil is detected, your finger pans the board and a resting palm is ignored. Pinch with two fingers to zoom. Tapping with the Text tool opens the keyboard (Scribble works too).
- **Present:** tap **Present → Add slide** to turn what's on screen into a 16:9 slide (a dashed frame with its number in a circle, only shown while editing). **Play** shows the slides full screen and flies between them: the camera pulls back far enough to show both slides, with a spotlight fading over to the next one, then zooms in. The show opens by zooming in from the whole board and ends on an overview where a tap jumps to any slide. Arrow keys, Space, clickers, taps and swipes move through it; Esc stops. Reorder slides by dragging them in the Present list. Slides are ordinary board elements (`type: 'slide'`), so they save, sync and undo like everything else, and they never appear in exports or link previews. Anyone with a view link can present.
- **Export:** PDF (vector, with Geist embedded), PNG and SVG. You can export the whole board or only the selection; a selected slide exports what's on it. Files are named after the board.
- **Boards & links:** every board gets its own short link (`/#k3v9x2pq7d4m`) and saves automatically. With cloud saving turned on (see below), that link opens the live board on any device. Recent boards are in the top-left menu, and **All boards** lists every board you have (searchable, with a small live preview of each), including ones made on your other devices. A board nobody has named goes by its first words (a heading, else the first note or shape with writing, else a link's title; `src/naming.ts`); the stored title stays "Untitled" until someone types a name, so the automatic one keeps up as the board changes.
- **Your boards on every device, no account:** board menu → **Connect your devices** shows your private **My Canvas link** (with a QR code to scan with your phone). Open it anywhere and all your boards appear there, with editing rights and your Pro; boards already on that device join the same list. On a new device you can also paste the link (**Connect your devices → Paste**). An iPhone/iPad Home Screen app keeps its own storage and can't be opened by links (the Camera app opens Safari), so until it's connected it offers **Scan code**: it reads the QR code with the camera inside Canvas (`src/components/ConnectApp.tsx`, jsQR loaded only when scanning; `camera=(self)` in vercel.json). Save the link in your notes or password manager and you can always get your boards back, even if the browser forgets them.
- **Share (free):** a **view link** lets anyone see the board as it changes. Only you edit, so nobody overwrites anyone.
- **Feedback (free):** people with the view link tap anything to **like** it or leave a short **note** (just a name, no account). You get a quiet count next to Share, a list that glides to each note, **Resolve**, and a switch to turn it off. Stored next to the board, never in it (`api/feedback.js`, `src/feedback.ts`), so it never shows in exports, presentations or previews. Copying a board you're viewing lives in the board menu, so viewers aren't nudged away from the original. To edit your boards on your other devices, use **Connect your devices** (board menu).
- **Edit together (Pro):** an **edit link** invites people to edit with you in real time: cursors with names, selections and drawings as they happen, avatars of who's there. Undo only undoes your own changes. The owner needs Pro; guests join free.
- **Welcome tour:** first-time visitors get a short animated welcome and three steps (Create, Everywhere, Share & present). On iPhone and iPad in Safari, a fourth step shows how to add Canvas to the Home Screen. It's shown once; add `?tour` to the address to see it again.
- **A calm, warm feel:** paper tones, things lift while dragged, land softly, fade when deleted and glide when tidied (all off with reduced motion). Optional **Sounds** in the board menu, made with Web Audio (`src/sound.ts`): an "ambient" audio session, so iPhone and iPad keep them quiet on silent.
- **Works offline:** a service worker (`public/sw.js`, registered in `src/main.tsx`, production only) keeps a copy of the app, so it opens without internet. Pages always come from the internet first (so a new release shows up straight away), the app's files are saved per release and older ones cleared, and `/api/` (boards, images, sync, sharing) is never touched. To switch it off, replace `public/sw.js` with the two-line version in its header comment and deploy.
- **A quick first load:** panels opened now and then (presenting, earlier versions, crop, voice, All boards, the stats page) are fetched when first opened, and in the background once the board is up (`src/lazy.tsx`); the Geist font is preloaded alongside the code (`preload-geist` in `vite.config.ts`), since the board waits for it. On a simulated slow phone (slow 4G, 4× slower processor) the board appears in about 2.1 s instead of 2.6 s. A new panel that's only shown sometimes belongs in `src/lazy.tsx`, unless people type into it straight away (those stay in the main code so no key goes astray).
- **Light and dark mode** (follows the system by default). On iPad you can "Add to Home Screen" to use it full-screen like an app.

## Front page (optional)

An animated front page for new visitors lives at **`/intro/`** (e.g. `canvas.kawus.com/intro/`): a hero whose headline writes itself in, ink that draws as you scroll, a moodboard that tidies itself, devices in sync and live cursors. It works on phones, in dark mode, and stays still for people who prefer reduced motion. You can always link to it.

**To show it to new visitors automatically:** in Vercel, **Settings → Environment Variables** → add `VITE_FRONT_PAGE` with the value `on`, then **Deployments → ⋯ → Redeploy**. From then on, someone opening Canvas for the first time (no boards yet, not opening a board link) lands on the front page; "Start drawing" takes them into the app, where the welcome tour skips its splash. Returning visitors and board links always go straight to the app. Remove the variable (or set it to anything else) and redeploy to switch it off. It's off by default.

The page is plain HTML, CSS and TypeScript in `intro/`, built alongside the app.

## Template pages

Two landing pages, each aimed at one kind of project and built to be found in search:

- `/templates/room-makeover-moodboard/`: home and interior projects
- `/templates/client-moodboard/`: designers presenting moodboards to clients

Each has a ready-made board behind **Use the free template** (`/#template=room-makeover` and `/#template=client-moodboard`). It opens as a brand-new board of the visitor's own, with its slides already marked. The boards live in `public/templates/*.json`; to change them, edit `scripts/make-templates.cjs` and run `node scripts/make-templates.cjs`. The pages share `templates/landing.css` and `templates/landing.ts`, and the moving picture is `public/media/present-teaser.mp4`.

Compare the two pages in **Vercel → Analytics → Pages** to see which kind of project draws more interest. Builds on Vercel also write `sitemap.xml` and `robots.txt`, so search engines find the template pages and the help centre.

## Security notes

**In place:** edit keys (only their hash is stored) guard every change and deletion; boards saved before edit keys existed can no longer be claimed by anyone (owners can *Make a copy*); My Canvas lists are encrypted in the browser; exports escape everything; link previews only ever reach public addresses (checked as each connection is made, and on every redirect) and only answer Canvas itself; the owner pages (`/#stats`, `/changelog/?admin`) need the owner key (`IDEAS_ADMIN_KEY`), with at most 10 wrong tries per visitor an hour; real payments refuse to start without `PRO_TOKEN_SECRET`; Stripe only ever gets the home page's address, never a board's; exported SVGs only embed Canvas's own fonts; security headers stop other sites from framing Canvas; analytics never sees what's after `?` or `#`.

**Fair-use limits** (`api/_limits.js`), so nobody can fill the database or run up costs: each visitor may add about **100 MB of new data a day** (boards, images, My Canvas; re-saving costs nothing) and fetch **200 link previews an hour** (a map picture counts as up to four), with **20,000 a day** for everyone together. Over the limit, saving pauses ("Couldn't sync — saved on this device, will retry") and resumes the next day; small saves that still fit keep going through. Change them with `LIMIT_STORAGE_MB`, `LIMIT_PREVIEWS_PER_HOUR` and `LIMIT_PREVIEWS_PER_DAY`. The smoke-test counters take at most 200 counts per visitor an hour. Visitors are told apart by a hashed internet address; nothing identifying is stored and the counters expire within a day.

**Security policy** (`vercel.json`): the browser only runs Canvas's own scripts (no inline code anywhere: the help pages use `help/head.js`, board links `public/open-board.js`), connects only to Canvas and Liveblocks, and only frames the player and map services. Adding a player service means adding its address to `frame-src` too; the build stops with a message if one is missing (`vite.config.ts`).

**Board check** (`src/sanitize.ts`): every board from outside the device (cloud, live editing, earlier versions, share links, templates, pasted copies) is checked before it's shown. It repairs rather than removes, keeps fields it doesn't know, and only leaves out pieces that can't be shown.

*Done in the November 2026 review:* owner key and limits on the owner pages, link previews checked as each connection is made, the go-live guard for payments, per-board commenter ids, `/unsubscribe/`, the security policy and the board check.

## Visitor analytics

[Vercel Web Analytics](https://vercel.com/docs/analytics) counts visits to the app, the front page and the help centre (cookieless). Only the page is sent — everything after `?` or `#` is removed first (`src/analytics.ts`), so board ids, edit keys and My Canvas links never reach it. To start collecting, open the project in Vercel → **Analytics** → **Enable**, then redeploy.

**Interest and the updates list.** Under **Connect your devices**, people can email themselves their My Canvas link (it opens their own email app via `mailto:`, so the link never reaches the server) and tick **Also send me rare updates about Canvas**. Only ticked addresses are stored, in the Redis hash `updates:list` (`api/updates.js`, at most 5 sign-ups per visitor per hour). Read the list in the Upstash console when you want to send an update, and end every update with the unsubscribe link `https://canvas.kawus.com/unsubscribe/?email=<their address>` (the address is filled in; it's removed only when they press the button). `/unsubscribe/` also takes the address off any idea it was left with. The stats page (`/#stats`) shows how many people are on the list and how many backed up their link.

**Made with Canvas.** People viewing a shared board see a small "Made with Canvas" link in the view-only bar, and PNG, PDF and SVG exports carry a quiet "Made with Canvas · canvas.kawus.com" line under the board (link-preview pictures don't; they have their own badge). The link goes to `/made-with-canvas/`, which shows the front page (a rewrite in `vercel.json`). Because it's its own address, **Analytics → Pages → /made-with-canvas/** shows how many visits shared boards bring in, without any tracking parameters.

## Link previews

Links to Canvas show a proper preview in messaging and social apps (iMessage, WhatsApp, Slack, LinkedIn, X…): a title, a description and the image `public/og.png` (1200 × 630). Help pages show their own topic as the title, and **board links** (`/b/<id>`, made by Share) show the board's own name and what's on it ("Kitchen moodboard — Canvas · 12 items: photos, sticky notes and links") and a **picture of the board**, via `api/share.js`. The picture (1200 × 630, `api/preview.js`) is made when you open Share and refreshed when you leave a shared board after changes; one per board, replaced in place, removed when the board is deleted. Boards never shared keep the general card. The link holds only the board's random id; an edit key stays after the `#`, which never reaches the server. The tags need the site's full address; Vercel provides the production domain at build time, or set `SITE_URL` (e.g. `https://canvas.kawus.com`) to choose it yourself.

To change the image, edit `scripts/og-image.html`, open it in a browser at 1200 × 630 and save a screenshot as `public/og.png`. Apps cache previews for a while: after a change, a link you already shared may keep the old preview for a few days.

## Help centre

User help lives at **`/help/`** (e.g. `canvas-xyz.vercel.app/help/`), separate from the canvas. People reach it from the **?** button (bottom right) and "How this works" links in the device and Pro dialogs. The **?** button also shows shortcuts that fit the device (keyboard shortcuts with Mac or Windows keys, touch and Pencil gestures on iPad, touch gestures on iPhone) and replays the welcome tour. It has a topic page per subject, search, and light/dark mode.

**To edit it**, change the Markdown files in `help/` — one file per topic, each `## Heading` becomes a question with its own link. The top of each file sets its title, description, Lucide icon and order. `help/_index.md` holds the popular questions on the start page. Link to another topic with `topic:devices#question-id` and to the app with `app:`. The pages are built with the app (`npm run build`); with `npm run dev` they update on reload.

## Keyboard shortcuts

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| V | Select | ⌘Z / ⇧⌘Z | Undo / Redo |
| H or Space | Pan | ⌘D | Duplicate |
| P | Pen | ⌘C / ⌘V | Copy / Paste |
| E | Eraser | ⌫ | Delete |
| R / O | Rectangle / Ellipse | [ / ] | Send back / Bring front |
| A / L | Arrow / Line | ⇧1 / ⇧0 | Zoom to fit / 100% |
| N | Sticky note | Enter | Edit selected text / label |
| I | Insert image | ⌥ + drag | Duplicate while dragging |
| ⌥A / ⌥H / ⌥D | Align left / centre / right | ⌥W / ⌥V / ⌥S | Align top / middle / bottom |
| ⇧⌥H / ⇧⌥V | Space evenly across / down | ⌘ while dragging | Don't snap |
| T | Text (or double-click canvas) | ⌘ + scroll / pinch | Zoom |
| Tab | Next note or shape, joined | ⇧2 | Zoom to selection |
| ? | Shortcuts & help | | |

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Deploy to Vercel

**1. Put the app online (about 2 minutes)**

1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Pick the `kawus/Canvas` repository and click **Import**. If it isn't listed, choose **Adjust GitHub App Permissions** and give Vercel access to it.
3. Leave the settings as they are (`vercel.json` already sets them) and click **Deploy**.

You get a public address like `canvas-xyz.vercel.app`. From then on, every push to the production branch redeploys automatically, and other branches get preview links.

> Vercel deploys the repository's default branch to production (currently still `claude/minimal-whiteboard-app-mcpcrw`).

**To do: make `main` the production branch.** A `main` branch now exists (created 31 Oct 2026, identical to the live app). Two settings finish the switch:

1. **GitHub** → github.com/kawus/Canvas → **Settings → General → Default branch** → click ⇄ → choose `main` → **Update**.
2. **Vercel** → the Canvas project → **Settings → Git → Production Branch** → `main` → **Save**.

Nothing on the live site changes when you do this. Afterwards, work happens on a `claude/…` branch (each push gets a Vercel preview link), and canvas.kawus.com only updates when that work is merged into `main` through a pull request. Once both settings are switched, remove this note.

At this stage everything works, but boards are saved only in the browser that made them. The Share button gives a link that contains *a copy* of the board.

**2. Turn on cloud links (about 2 minutes, free tier)**

So that a board's own link opens the live board on any device:

1. In your Vercel project, open the **Storage** tab, or go to the [Upstash for Redis](https://vercel.com/marketplace/upstash) integration in the Marketplace.
2. Create a free Redis database and connect it to this project. Vercel adds the connection settings (environment variables) for you.
3. Redeploy: **Deployments → ⋯ → Redeploy**.

Check it worked: open the app, draw something, and a small cloud icon appears next to the board name. Share now offers **Live board** (anyone with the link can open and edit it) or **A copy** (the snapshot link, as before).

The function accepts either `KV_REST_API_URL` + `KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, so it works whichever names the integration uses. If the cloud icon doesn't appear, check **Settings → Environment Variables** for one of these pairs.

**3. Turn on live collaboration (about 3 minutes, free tier)**

1. Sign up at [liveblocks.io](https://liveblocks.io) and create a project.
2. In the Liveblocks dashboard, open **API keys** and copy the **secret key**.
3. In your Vercel project: **Settings → Environment Variables** → add `LIVEBLOCKS_SECRET_KEY` with that value.
4. Redeploy: **Deployments → ⋯ → Redeploy**.

(The [Liveblocks integration](https://vercel.com/marketplace/liveblocks) on the Vercel Marketplace can add the key for you instead.)

Check it worked: open a board, click **Share → Copy link**, and open the link in another browser. You'll see each other's cursors.

Free plan: up to 10 people on a board at once, 500 active boards and 3,000 live minutes a month, with a small Liveblocks badge. To save minutes, only boards whose live link has been shared connect, and a board disconnects when its tab has been in the background for a minute.

**4. Canvas Pro: the Founder licence**

Pro is sold as a one-time **Founder licence** (default €19, `FOUNDER_PRICE` in cents and `PRO_CURRENCY`). It includes live editing together, no "Made with Canvas" mark on the founder's shared boards and exports, and every later Pro feature. Founders are remembered in Redis (`founder:<customer>`) and on the Stripe customer (`metadata.canvas_founder`), so a wiped database doesn't lose them. The stats page counts **founders who paid**. The monthly/yearly subscription code is still there but isn't offered in the app.

**Going live with real payments (checklist):**

1. In Vercel → **Settings → Environment Variables**, add **`PRO_TOKEN_SECRET`**: a long random value (40+ characters, for example from your password manager's generator). Never change it later, or every founder is signed out.
2. Add `PRO_CURRENCY` = `eur` and, if you want another price, `FOUNDER_PRICE` (in cents, e.g. `2900` for €29).
3. Test first: add `STRIPE_SECRET_KEY` with your **test** key (`sk_test_…`), redeploy, open **board menu → Canvas Pro → Become a founder** and pay with the test card `4242 4242 4242 4242`. You should come back with Pro on, and the Export menu note gone.
4. In Stripe, turn on **Settings → Customer emails → Successful payments** so buyers get a receipt.
5. Go live: activate your Stripe account, replace `STRIPE_SECRET_KEY` with the live key (`sk_live_…`) and redeploy.

**Before payments (smoke test)**

Until a Stripe key is added, Pro runs as a **smoke test** ("fake door"): people see the real offer (locked "Edit together", pricing, Continue button), but nobody is charged. Choosing a plan records the interest and unlocks free early access on that device. The same page also shows **Board sync**: how many "anything new?" checks open boards make each day (each is one small database read), with a monthly projection to compare against your Upstash plan. See the smoke-test results at **`/#stats`** on your site: how many hit the Pro feature, looked at the offer and chose monthly or yearly (counted anonymously, once per device). Set `PRO_MODE=off` in Vercel to switch the paywall off entirely.

To take payments:

1. Create a [Stripe](https://dashboard.stripe.com) account. Keep **Test mode** on while you try it.
2. **Developers → API keys** → copy the **Secret key** (`sk_test_…`).
3. In Vercel: **Settings → Environment Variables** → add `STRIPE_SECRET_KEY`, then **Redeploy**.
4. Try it: **Share → Edit together → Upgrade to Pro**, and pay with the test card `4242 4242 4242 4242` (any future date, any CVC).

The app creates the "Canvas Founder licence" product and its price in Stripe on first use (and the older subscription prices, `PRO_PRICE_MONTH` / `PRO_PRICE_YEAR`, if they're ever used again). To take real payments, activate your Stripe account, switch to live mode, replace the key with the live one (`sk_live_…`) and redeploy.

Adding the key ends the smoke test: early-access unlocks stop working and those people see the real offer. There are no accounts: after paying, Pro is stored in the browser, and the **My Canvas link** (board menu → Connect your devices) brings it to your other devices along with your boards. **Billing & receipts** (board menu) opens Stripe's billing page with receipts and invoices.

**Other static hosts** (Netlify, GitHub Pages, …): upload `dist/` after `npm run build`. Everything works except cloud links, which need the `api/` function.

## How saving works

- **On the device, always.** Every change is saved in the browser (IndexedDB) right away, so the app works offline and opens instantly.
- **In the cloud, when it's turned on.** Shortly after you stop drawing, the board is uploaded (`api/board.js` → Redis), keyed by the random id in its link. Opening the link on another device downloads it. While a board is open, Canvas checks whether it changed elsewhere — every 10 seconds while it's being worked on, easing off to every 30 seconds and then once a minute when it's quiet (a tiny "anything new?" request; the board itself is only downloaded when it did) and applies the changes in place, keeping your selection and view. The cloud icon next to the title shows the state: saving, saved, or offline (offline changes upload when you're back online).
- **No accounts.** A board's id is enough to view it. Editing needs its edit key, which only the owner / edit link carries (`#id.key`); the server keeps just a hash of it, and the app removes it from the address bar after opening. Boards with no edits for a year expire from the cloud.
- **My Canvas (your list of boards).** Each browser keeps a list of your boards, with their edit keys and your Pro pass. It's encrypted in the browser with a secret that exists only in your My Canvas link, then backed up (`api/library.js` → Redis), so the server stores it but can't read it. Opening the link on another device brings in the list; boards you add, rename or delete on one device show up on the others. The app also asks the browser to keep its storage, so Safari is less likely to clear it.
- **Live collaboration (when set up).** Shared boards also join a Liveblocks room that keeps everyone in sync in real time; changes merge per element, so two people can work on different things at the same time. Without Liveblocks, two people editing at the same moment: the last save wins.

## Project layout

```
src/
  controller.ts   pointer/pen/touch/wheel handling (all canvas gestures)
  geometry.ts     bounds, hit-testing, move/resize math
  render.ts       element → SVG primitives (shared by canvas and exports)
  export.ts       PDF / PNG / SVG export
  storage.ts      IndexedDB boards + share-link encoding
  cloud.ts        client for the cloud save endpoint
  assets.ts       image storage (device + cloud) and loading
  images.ts       image import: paste, drop, picker, downscaling
  layout.ts       wrapping / auto-fitting text in stickies and shapes
  bindings.ts     arrows attached to shapes
  snap.ts         smart guides, equal spacing and grid snapping
  moodboard.ts    link cards, web images, colour swatches, palettes
  placement.ts    finding free space for new items
  boards.ts       routing by URL, autosave, cloud sync, new/duplicate/delete
  collab.ts       live collaboration (Liveblocks room ⇄ local store, presence)
  pro.ts          Canvas Pro on the client (checkout, Pro token)
  library.ts      My Canvas: your encrypted list of boards, synced across devices
  store.ts        app state (zustand) with undo/redo
  help.ts         links to the help centre
  components/     toolbar, style bar, menus, overlays
help/             help centre: one Markdown file per topic, plus its CSS and search script
intro/            the optional front page for new visitors (/intro/)
scripts/help.ts   builds help/*.md into the /help/ pages (a Vite plugin)
api/
  board.js        Vercel Function: GET / PUT / DELETE a board in Redis
  asset.js        Vercel Function: images, stored by content hash
  collab.js       Vercel Function: Liveblocks sign-in for a board's room (editors, Pro boards)
  pro.js          Vercel Function: Stripe Checkout, Pro status, billing portal
  _pro.js         Stripe helpers and signed Pro tokens
  unfurl.js       Vercel Function: link previews and images from other sites
  library.js      Vercel Function: stores your encrypted My Canvas list
  _redis.js       shared Redis (Upstash REST) helper
```

Built with Vite, React, TypeScript, [perfect-freehand](https://github.com/steveruizok/perfect-freehand), [Lucide](https://lucide.dev) icons, [Geist](https://vercel.com/font) (SIL OFL), jsPDF + svg2pdf.js.
