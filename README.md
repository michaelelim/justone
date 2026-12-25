# Just One

Live site: <https://michaelelim.github.io/justone/>  
GitHub: <https://github.com/michaelelim/justone>  
Home-page card: <https://michaelelim.github.io/>

A phone party app based on the cooperative board game **Just One** (rules: <https://www.ultraboardgames.com/just-one/game-rules.php>).

The host plays on the main screen (laptop, TV or tablet) and also has admin controls. Everyone else joins on their own phone by scanning the QR code or typing a six-character room code. Each screen is a player's private easel, and the guesser never receives the card words until the reveal.

Built with the phone-join technique from `phone-join-tech-for-new-game.md`: a static site, no app install, no backend server, and no accounts. The host browser owns the game state; phones talk to it over MQTT over secure WebSockets.

## How to play

- **Host a room** on a laptop, TV or tablet. The host plays too: put your name at the table in the lobby. The lobby shows a QR code and room code; tap the QR to show it full screen.
- **Join** from a phone with the QR code or room code and a display name. The host counts as one player, so you need **3 to 10 players total**: the host plus at least 2 phones. Admin controls (start, skip an offline player, move on, call a guess, play again) stay on the host screen.
- **Host playing** — when the host is the guesser, the card words stay hidden on the big screen. When the host is a clue writer, the card and clue boxes appear on the host screen, and the clue writer on a phone still writes on their own phone.
- **Pick a number** — the guesser picks 1 to 5 without seeing the card. That number selects the secret word the others must clue.
- **Write a clue** — every other player secretly writes a single word for the chosen word. With exactly **3 players**, each clue writer gives **2 clues** (the official 3-player variant). With 4 or more, each gives 1.
- **Clue rules** — one word only; digits, acronyms, onomatopoeia and symbols count as words. The mystery word, close variants of it, and words from the same family are rejected. Identical clues and same-family clues cancel each other out.
- **Compare clues** — the guesser closes their eyes. Every submitted clue appears on the other phones and the host screen; identical clues and simple word-family matches (plurals, -ing/-ed forms) are cancelled automatically. The table can tap any clue to cancel or restore it for judgment calls like Prince/Princess. Players can also tap the heart button on a clue to like it: liked clues are highlighted in yellow and show a like count on every screen, including the guesser's, and tapping again removes the like. Clues keep their submitted order. If every clue is cancelled, the card is returned to the box with no guess.
- **One guess** — the guesser types one guess or skips. The table (on the host screen) or the guesser confirms whether it was right; pronunciation counts. If the guess is wrong, the current card and the next card in the deck are returned to the box. Skipping loses only the current card.
- **Final turn** — if the guesser is wrong on the last card, one previously guessed card is removed from the score as well.
- **Admin verdict override** — on the host result screen after a turn (and on the final score screen for the last turn), the host can flip a verdict between Correct and Wrong. The score, solved cards, deck/discard count and final tally are recalculated to match, so the next turn continues correctly.
- **Score** — start with 13 cards. The game ends when the deck is empty; the team score is the number of cards kept. The official tiers are shown on the final screen: 13 Perfect score!, 12 Incredible!, 11 Awesome!, 9–10 Wow, not bad at all!, 7–8 You're in the average., 4–6 That's a good start., 0–3 Try again.
- **Play again** — the host can restart with the same room once the game ends.

### App pacing timers

The physical game has no timer for writing clues or guessing. To keep a party moving, the app adds: 90 seconds for clues, 10 seconds to check/review clues, 90 seconds for the guess, and 5.5 seconds between turns before the next turn starts on its own. The host screen has buttons to move on sooner.

## Tech

- Static HTML, CSS and vanilla JavaScript with ES modules. No build step, no npm packages, no backend.
- The host browser (`host` role) is the single source of truth: deck, card, clues, cancellations, guesses, penalties and score.
- Snapshot messages are sent separately to every player, including the host: the active guesser never receives the card words until the word is revealed, and clue writers never receive other writers' clues while writing. When the host is the guesser, the host screen also hides the card words and the compare board.
- The host is a player entry in the game state (`isHost: true`), stays connected locally, and is in the turn rotation like everyone else. Phones are capped so the room holds at most 10 players including the host.
- Room codes use an unambiguous alphabet (no `0`, `O`, `1`, `I`). The QR code is just `?room=CODE` (plus the relay index). Tapping the QR on the host screen shows it full screen.
- Phones reconnect to the same room as the same player after a reload or screen lock: identity is saved in `localStorage` per room, and wake/focus sends a fresh hello. Tapping Leave forgets that phone's place in the room.
- The phone-join pattern is copied from the notes: MQTT over WSS with QoS 0, one topic per room (`openbot-justone-v1/<CODE>`), host-authoritative snapshots, join retry every 2.5 s, ping every 4 s, 15 s disconnect / 60 s eviction, 8 s/30 s host-lost checks, and a 10-phone cap.
- QR generation, QR camera scanning and the MQTT client are vendored under `vendor/`; nothing is loaded from a CDN.
- Card words are an original bundled list of 130 cards × 5 words in `cards.js`, so the game works with no network content beyond the relay.

## Run locally

Serve the folder over HTTP:

```sh
python3 -m http.server 8765 --bind 0.0.0.0
```

Then open `http://127.0.0.1:8765` for the host screen. Phones on the same Wi-Fi can open `http://<computer-LAN-IP>:8765` and type the room code. Camera QR scanning needs HTTPS (or localhost), so on plain HTTP use the typed room code.

For a public room link that any phone can open from anywhere, host this folder on any static HTTPS site (OpenBot site, GitHub Pages, Netlify, and so on).

The host tab must stay open and awake. Closing or reloading it ends the session for everyone. Phones can lock and rejoin; the host cannot.

## Files

- `index.html` — page shell, preview tags, favicon
- `styles.css` — responsive host-table and phone UI
- `app.js` — screens, host/player flow, presence, timers, QR display and scanner
- `rules.js` — pure rules: deck deal, clue validation, word-family comparison, cancellation, score table
- `cards.js` — 130 bundled cards, 5 words each
- `net.js` — room codes, MQTT transport, join-link parsing
- `vendor/` — `mqtt.min.js`, `qrcode.js`, `jsqr.js`

## Public broker note

The public MQTT brokers used by the phone pattern are unauthenticated and only secure in transit. The six-character room code is effectively the room's only key, so treat it as public to anyone who knows it and never send secrets or personal data through the room. Public brokers can briefly drop or delay messages; snapshots are resent on every heartbeat and state change, and a phone that sleeps rejoins with the same identity.
