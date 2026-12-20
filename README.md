# Gutter Six

Third-person sewer deathmatch you play with your friends. No bots, just real players. This folder is the whole website: the game (`index.html`) and a small server (`server.js`) that runs the live matches and saves everyone's records.

## Play on your own computer

1. Install Node.js 18 or newer from https://nodejs.org
2. Open a terminal in this folder and run:
   ```
   npm install
   npm start
   ```
3. Open http://localhost:3000

Friends on the same Wi-Fi can join at `http://YOUR-COMPUTER'S-IP:3000`. To find your IP on Windows, run `ipconfig`. On a Mac, look in System Settings > Wi-Fi > Details.

## Put it online so anyone can join

Any host that runs Node.js and allows WebSockets will work. Here's how to do it on Render:

1. Make a free GitHub account and a new repository, then upload every file in this folder except `node_modules`.
2. On https://render.com, choose **New > Web Service** and connect that repository.
3. Set **Build Command** to `npm install` and **Start Command** to `npm start`.
4. Deploy. You'll get a link like `https://gutter-six.onrender.com` to send to friends.

Things to know about Render's free plan:
- The site goes to sleep when nobody's playing, so the first visit after a break takes about a minute to load.
- Saved records can get wiped when the server restarts. To keep them for good, add a persistent disk on a paid plan, mount it at `/var/data`, and add the environment variable `RECORDS_FILE=/var/data/records.json`.

Railway and Fly.io set up the same way. Static-only hosts like GitHub Pages or Netlify can serve `index.html`, but multiplayer won't work there, because they can't run the server.

## Notes

- Up to 16 players at once.
- Records count only kills between real players. They live in `records.json` next to the server.
- Supply keys and gun skins are saved per player in `saves.json` next to the server (and in the player's browser as a backup). On Render's free plan, add a disk and set `SAVES_FILE=/var/data/saves.json` so they survive restarts.
- There are no logins, so a player's record is tied to their browser. Clearing site data starts them fresh.
- On a public site, anyone can read the dev menu passcode in the page source. Change `DEV_PASS` in `index.html` if you want, but don't treat it as real security.
