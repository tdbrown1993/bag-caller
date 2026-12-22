# Heavy bag caller

A boxing round timer that calls punch combinations out loud. Plain HTML, CSS and JavaScript: no framework, no build step, no account needed to run it.

## Files

| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The app |
| `manifest.webmanifest`, `icons/` | Home screen install |
| `sw.js` | Offline use |
| `tests/` | Tests for the parser, timer, round script and workout files |

## Put it online (free)

It must be served over **https**. Opening `index.html` from a folder works for a quick look, but it cannot be installed or used offline.

Pick one. Both need a free account.

**Netlify (drag and drop)**
1. Sign in at netlify.com and open <https://app.netlify.com/drop>.
2. Drag this whole `boxing-timer` folder onto the page.
3. Copy the `https://….netlify.app` address. You can rename it under Site configuration.
4. To update later, drag the folder onto the site's Deploys page.

**GitHub Pages**
1. On github.com create a new public repository, for example `bag-caller`.
2. Choose "uploading an existing file" and drag in the *contents* of this folder (include `icons`). Commit.
3. Settings → Pages → Source "Deploy from a branch" → branch `main`, folder `/ (root)` → Save.
4. After a minute or two the address is `https://YOUR-NAME.github.io/bag-caller/`.

A public repository or site means anyone with the address can open the app. Your saved workouts are not part of it: they stay on your device.

## Add it to your iPhone home screen

1. Open the address in **Safari**.
2. Tap **Share** (the square with an arrow; on newer iOS it may be behind the **⋯** button).
3. Tap **Add to Home Screen**, leave "Open as Web App" on if shown, then **Add**.
4. Open it from the new icon once while online, so it can save itself for offline use.

The home screen app keeps its **own storage**, separate from Safari. Make your workouts in the home screen app, or export from one and import into the other.

## Moving workouts between devices

**Saved workouts → Export all workouts** makes a `.json` file (on iPhone, choose "Save to Files" or AirDrop it). On the other device use **Import workouts**. Importing adds workouts and never overwrites one you already have; a different workout with the same name is added as "Name 2".

Workouts saved in the old single-file version are not moved automatically, because they belong to a different address. In the old version, load each one and tap **Copy list as text**, then in the new app paste it and tap **Save as new workout**. Set the rounds and rest again and tap **Update**.

## Progress

The Progress tab counts workouts with at least 30 seconds of round time: workouts this week against your goal, rounds, bag time and calls. History stays on this device and is not part of the export file.

## Round script

Turn on **Round script**, add a list for each kind of round (warm-up, power…), type combos using the same notation, then choose a list for each round. One list can serve several rounds. Rounds left on "Main combo list" use your ticked combos. Save the workout to keep the script.

## Sound on iPhone

- Tap **Test voice and bell** before you start. iPhone only allows sound after a tap.
- "Keep music on this phone playing" off (default): the bell sounds even with the silent switch on. On: it mixes with music on the phone but obeys the silent switch.
- Keep the app open and the screen on. iPhone stops timers and speech when the screen locks or you switch apps.
- The screen stays awake by itself on recent iOS (home screen apps need iOS 18.4 or later). On older versions set Auto-Lock to Never while training.
- If sound stops after plugging in or pulling headphones, or after a call, tap **Pause** then **Resume**.

### Check on your own phone
These cannot be tested without the real hardware:
- [ ] Bell and voice through wired headphones
- [ ] Unplug and replug mid-round, then Pause and Resume
- [ ] Spotify playing on Sonos via Spotify Connect keeps playing while the bell and voice sound on the phone
- [ ] A full multi-round workout with no calls going silent
- [ ] Silent switch on: bell still sounds

## Changing the app

Edit the files and upload them again. Phones pick up the new version the next time they open the app online.

## Tests

```bash
./tests/run.sh
```

Or open `tests/index.html` in a browser.
