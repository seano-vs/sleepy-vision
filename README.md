# Sleepy Vision

Your [Sleeper](https://sleeper.com) fantasy football leagues on **Even Realities G2** glasses.

Enter your Sleeper username once on your phone. After that the glasses show:

- **League list**: every league you're in, with a ▲/▼ live score for this week's matchup (or your record and rank when there's no game)
- **Matchup**: you vs. your opponent, the margin, and your record, rank and points for
- **Your lineup** and **opponent's lineup**: each starter's points, plus the team total in the title
- **Standings**: rank, record and points for, with your team marked `›`

Data refreshes every minute while the app is open. You need no login or API key, because Sleeper's API is public and read-only.

## Controls

| Gesture (temple or ring) | League list         | Inside a league                    |
| ------------------------ | ------------------- | ---------------------------------- |
| Swipe                    | move the selection  | previous / next page               |
| Tap                      | open league         | next page (wraps)                  |
| Double-tap               | exit                | back to the list                   |
| Long press (menu)        | Refresh, All leagues | Refresh, All leagues              |

If you only have one league (or hide all but one), it opens straight to that league.

## On the phone

The phone page (the plugin's WebView in the Even app) has:

- a **username** field. It's checked against Sleeper and saved in the Even app's storage
- a **live preview** of the glasses display. Its buttons (or the arrow keys, Enter and Esc) work the glasses too
- **league toggles** that pick which leagues show up on the glasses

## Try it on your glasses (no computer needed)

Every push builds the app and publishes it to GitHub Pages at
**https://seano-vs.github.io/sleepy-vision/**. The Even app's developer mode can load that URL directly:

1. One-time setup: in the repo, open **Settings → Pages** and set **Source** to **GitHub Actions**. Then re-run the latest "Build and deploy" workflow.
2. In the Even app, turn on developer mode and scan this QR code. It's just the URL above, so show it on any other screen.

   <img src="docs/dev-qr.png" width="200" alt="QR code for https://seano-vs.github.io/sleepy-vision/">

3. Enter your Sleeper username on the page that opens. The glasses update right away.

Each workflow run also attaches the packaged `sleepy-vision.ehpk` as a downloadable artifact. You can upload it through the Even Hub developer portal for a beta install.

## Development

```bash
npm install
npm run dev          # http://localhost:5173 (add ?demo for offline sample data)
npm test             # unit tests (layout, data model, navigation, event mapping)
npm run qr           # QR code to sideload the dev server in the Even app (dev mode)
npm run pack         # build + produce sleepy-vision.ehpk
```

In a normal browser the page runs in preview mode. `?demo` replays a real public league from Sleeper's API docs as "week 10", so you can try every screen without an account.

To publish: `npx evenhub login`, then `npx evenhub create sleepy-vision.ehpk --name "Sleepy Vision" --tagline "Your Sleeper leagues at a glance"`. Before that, change `package_id` in `app.json` to one you own.

### Layout

```
src/
  sleeper.ts            Sleeper REST client
  players.ts            per-player name lookup + cache (the full player dump is ~15 MB)
  model.ts              standings / matchup / lineup summaries (pure)
  service.ts            loads everything for one user
  storage.ts            settings, backed by Even app storage or localStorage
  glasses/
    layout.ts           pixel-accurate columns using the G2 font metrics (@evenrealities/pretext)
    screens.ts          builds each glasses screen as text
    controller.ts       navigation, refresh and input handling
    even-host.ts        renders to the G2 via the Even Hub SDK; maps touch events
    preview-host.ts     the on-phone 576×288 mock
  demo/                 fixture data for ?demo and tests
```

The G2 display is 576×288 with a proportional font and a 27px line height. Each screen is a header text container plus a body that is either a list (home) or a text container (league pages), and pages are sized to 9 lines so the firmware never has to scroll. Columns are aligned by padding with spaces, measured with the firmware's own font metrics. Characters the glasses can't draw, such as flag emoji, are stripped from team names.
