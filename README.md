# Bildequiz / Julequiz 🖼️

A picture quiz for family game night. Each photo starts distorted and becomes clearer step by step. The phones are buzzers, and the PC runs everything: a console for the host and a presentation on the projector.

## Running it

```
npm install
npm start
```

1. **Console (laptop screen):** create a new game, or open one from the list of recent quizzes or with **Åpne fil…**.
   - A game is one `.imgquiz` file that you can save anywhere (it is a zip with `game.json`, `images/` and `faces/`). **💾 Lagre** / Ctrl+S saves, **Lagre som…** / Ctrl+Shift+S saves a copy elsewhere. The first save asks where.
   - While you edit, every change is autosaved to a working copy in `%APPDATA%\Bildequiz\work\`. If the app closes without saving (or crashes), the start screen offers to restore those changes. Closing a game with unsaved changes asks whether to save.
   - The recent list is kept in `%APPDATA%\Bildequiz\recent.json`.
   - Old game folders from the first version can be opened by picking their `game.json` in **Åpne fil…**; they open as a new unsaved game.
2. **Innstillinger** (settings):
   - title, subtitle and theme (*Standard* or *Jul*)
   - steps per image (default 10)
   - optional timers: **Bildetid** (image time; when it runs out, the answer image is shown) and **Automatiske steg** (automatic steps: moves through the filter steps by itself and stops on the answer image; off by default, so you step through yourself). Moving on to the next picture is always a click on the PC
   - **Poeng** (points): **1 poeng** for every correct answer, or **Tidlig gir mer** (earlier gives more): points by the step the picture was at when the player buzzed, from as many points as there are steps on the first step down to 1 on the last step before the answer image. The presenter's Riktig button shows the points, and the projector shows them with "Riktig!".
   - **Svartid** (answer time): 3–60 s after a buzz, while the other buzzers are locked; they open again by themselves when time is up. The last notch on the slider, **Manuell**, keeps the buzzers locked until you press Riktig, Feil or Fortsett
3. **Spillere** (players): 0–8 characters made on the PC, each with a name, colour, outfit, headwear and an item in the hand. A face can come from an uploaded photo, from the webcam, or from the built-in cartoon face. Photos are cut out automatically (head, hair and beard, without neck and clothes) with MediaPipe's offline `selfie_multiclass_256x256` model in `src/web/public/models/`, then you adjust the fit to the eye and chin guides. A second model (`face_landmarker.task`, also offline) finds the eyes and chin, and the photo is turned, scaled and moved so the eyes sit level on the eye line and the chin on the chin line: no sliders. Drag (and pinch/twist on phones, scroll on the PC) to nudge it. If no face is found, the photo gets a soft rounded edge instead. On phones the cutout runs on the PC, and a loading screen shows meanwhile.
   - **Spillere kan lage sin egen figur på mobilen** (players can make their own character on the phone; on by default) is at the top of this tab. When on, phones can pick from the PC's characters *or* make their own in three steps: (1) name, (2) a face photo with the automatic cutout, or skip ("Ta bilde" opens a live camera in the page with the eye and chin guides, flip front/back, a shutter and flash: the rear camera's lamp, or a white screen flash on the front camera), (3) colour, outfit, headwear and item, then **Bli med**. If the PC has no characters, phones go straight to the name step, and **Bytt** (switch character) is hidden. The AI cutout runs on the PC: the phone sends the photo to the app, so phones never download the model. The maker can change their look or retake the photo later with **✏️ Endre utseende** (the full editor). Characters made on phones only last for the presentation (max 8 in total): they are not saved in the game, and their photos are deleted when the presentation ends. A phone that lost its connection (browser closed, or the QR code scanned again in another browser) sees its character with **Logg inn igjen** (log in again) and can take it back.
   - While presenting, the title screen, the scoreboard and the phones only show the characters someone has chosen on a connected phone. Anyone with points stays visible while their phone sleeps.
4. **Bilder** (images):
   - Add images with **Legg til bilder**, **Legg til mappe**, or drag and drop.
   - Each image gets one of 16 reveal effects, the same ones as the original PowerPoint generator: ruter, trekanter, sekskanter, glasskår, diamanter, sirkler (cover shapes that disappear, dull areas first and faces last), uskarp, mørke, Turing-mønster, piksler, TV-støy, skisse, virvel, zoom, lyskjegler, persienner.
   - Random picks never use the same type of effect twice in a row (the four tile shapes count as one type).
   - You can change the filter per image. Effects with randomness in them (the six cover shapes, TV-støy and lyskjegler) get a 🎲 / **Ny variant** button that rolls a new variant.
   - **Zoom** and **Virvel** get a 🎯 **Juster for hånd** button instead. It opens a tuning window: click (or drag) on the photo where the zoom starts or where the swirl has its centre. For zoom, a slider sets how close the first step is (1.5–40 % of the image). The dashed box shows what step 1 shows, and the preview on the right updates live. Without tuning, zoom picks the most detailed area near the centre and the swirl is centred.
   - **Tilfeldig alle** shuffles the order and re-rolls every effect. The **⚙ filtre** button next to it chooses which effects it (and newly added images) may pick from.
5. **▶ Start presentasjon** opens the presentation fullscreen on the second display, or maximised if there is only one display. The title slide shows a QR code. Phones on the same Wi-Fi scan it and pick a character; each character can be held by one phone only.
6. On first launch, Windows Firewall asks about Electron. Allow **Private networks**.
7. **Phones use HTTPS** (browsers only allow the live camera on secure pages). The PC makes its own certificate once (`tls.json` in `%APPDATA%\Bildequiz`, made again if the PC's network address changes), so **each phone shows a "connection not private" warning the first time**: tap *Advanced* → *Continue*. The QR code on the title slide and the presenter view both explain this. Plain `http://` links from phones are redirected to `https://`. The PC's own windows keep using `http://localhost`. If the certificate can't be made, phones fall back to plain http and "Ta bilde" opens the phone's camera app instead.

### During the game

- **Keys** (presentation window, a clicker, or the console): → / Space next step · ← previous step · F answer (fasit) · N next image · Q corner QR · S scoreboard · Esc ends the presentation (after a warning that the points are lost). In the console also: R correct · W wrong.
- **Buzzing:** the first buzz wins and gets the buzz animation. Everyone gets one buzz per image. A new image opens all buzzers again, and so does a round where everyone has buzzed.
- **Riktig (+1)** gives the point and plays the remaining steps quickly up to the answer.
- **Feil** (wrong) or **Fortsett** (continue) opens the buzzers again and resumes the timers.
- **Bildetid** pauses while someone is answering. When it runs out, the image jumps to the answer.
- **Automatiske steg** pause on a buzz and resume on Feil/Fortsett or when the answer time runs out. They stop on the answer image.
- Scores only last for one presentation and are not saved. Ending the presentation (Avslutt, Esc or closing the window) asks first, since all points are lost.

## Structure

- `src/main/`:
  - `main.ts`: Electron windows and IPC
  - `preload.ts`: `window.api` for the console
  - `storage.ts`: `.imgquiz` files, working copies and the recent list
  - `server.ts`: Express/Socket.IO on port 3000, which holds the session state machine
- `src/shared/`: game file types, avatar parts, filter list, socket protocol
- `src/web/` (Vite multi-page):
  - `console.html`: host console (editor and presenter)
  - `present.html`: projector
  - `index.html`: phones
  - `filters.html`: debug page that shows every filter × step, e.g. `/filters.html?src=/media/images/<file>`
- `src/web/filters/`: the deterministic filter engine. Steps are generated from `(image, filter, seed, step)`, so nothing is pre-rendered.

### Testing without Electron

```
npm run build
GAME_PORT=3100 GAME_DIR=<game folder> GAME_PRESENT=1 node dist-main/main/standalone.js
```

This serves the game folder and starts presenting `game.json` right away. Open `http://localhost:3100/present.html` and `http://localhost:3100/` in a browser.
