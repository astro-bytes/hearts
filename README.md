# Hearts

A scorekeeper for Hearts. See who to pass to, tap in the hearts you took and let the app check that every hand adds up.

Phones show who to pass to. After each hand, players tap in the hearts and queen of spades they took, and the app checks that everything adds up before scoring it.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server introduces them, so everyone needs internet to load the page and join.

- `index.html`: the page
- `game.js`: the rules and scoring
- `app.js`: this game's screens
- `core.js` and `style.css`: the connections, saved games, common screens and styles shared by Astrobytes games
- `peerjs.min.js` and `qrcode.js`: MIT-licensed libraries, listed in `THIRD-PARTY.txt`

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved.
