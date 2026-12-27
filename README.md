<img src="assets/icon.png" alt="" width="96" align="right">

# Imagequiz

**A free picture-guessing party game (photo quiz) for the living room.** Photos start hidden behind an effect – tiles, blur, pixels, a swirl, a zoom into one tiny detail – and dissolve step by step. Everyone plays on their own phone as a buzzer: the first to buzz gets to answer. The earlier you guess, the more you can win.

Think of it as a mix of **Kahoot** and a **Jackbox party game**, built for a family or friends night around one TV.

**You bring the content.** Use your own photos – holiday pictures, baby photos of the guests, close-ups of things in the house, famous places – and the app turns them into a quiz. **Nothing is uploaded anywhere: the whole party game runs on your own PC and your own Wi-Fi.**

Play with family and friends, create your own avatars using phone camera, and reminisce over shared memories together. Or create your own trivia game using images of for example landmarks, people, paintings, places, etc.!

- **Guess the picture:** 16 reveal effects, from mosaic tiles to a slow zoom out of a detail.
- **Phones as buzzers:** players scan a QR code and play in the browser. No app to install, no accounts.
- **Your own characters:** each player takes a selfie and dresses up a cartoon character.
- **Offline and private:** runs on a Windows PC and your home Wi-Fi.
- **Free,** with all the source code here, in English and Norwegian. [Download the Windows app](https://github.com/theobix/imagequiz/releases/latest).

> **Warning: this project is 100% AI-generated and has not been reviewed by a human.** The code, the design and this README were written by an AI coding assistant from a user's instructions. It has been tried out at a family game night, but nobody has read through the code. Use it at your own risk, and don't expose the server to the internet.

## Make your own picture quiz, step by step

### What you need

- A Windows PC (it is the only system it has been used on) with a TV or projector connected, if you have one.
- One phone per player, on the same Wi-Fi as the PC.
- A folder of photos.

### 1. Install and start it

Choose one of the two ways:

#### Option A: download the app (easiest)

1. Go to the [latest release](https://github.com/theobix/imagequiz/releases/latest).
2. Download one of these:
   - **`Imagequiz-Setup-<version>.exe`**: installs the app, with a desktop and Start menu shortcut.
   - **`Imagequiz-Portable-<version>.exe`**: no installation; just run the file.
3. Start Imagequiz. The app is not signed, so Windows SmartScreen may say *"Windows protected your PC"*: click **More info**, then **Run anyway**.

#### Option B: run it from the source code

For people who want to look at or change the code.

1. Install [Node.js](https://nodejs.org/) (the LTS version).
2. Download this project: **Code → Download ZIP** on GitHub and unzip it, or `git clone https://github.com/theobix/imagequiz.git`.
3. Open a terminal in the project folder and run:

   ```
   npm install
   npm start
   ```

Either way: the first time, Windows Firewall asks whether the app may use the network. Allow **Private networks**, otherwise phones can't connect.

The app is in English; switch to Norwegian with the **English | Norsk** button on the start screen or in **Settings**. The phones and the big screen follow along.

### 2. Create a game

On the start screen, type a name and press **Create new game**. Save it with **Save** (Ctrl+S): the whole quiz, photos included, becomes one `.imgquiz` file you can keep, copy or send to someone else.

### 3. Add your photos

In the **Images** tab, press **Add images** or **Add folder**, or drag photos onto the window.

- Every photo gets a random reveal effect. Pick another one from the list if you like, and use the preview on the right to see every step.
- **Shuffle all** mixes the order and the effects. The filter button next to it chooses which effects are allowed.
- For the zoom and swirl effects, **Adjust by hand** lets you click where the zoom starts – for example on a small detail that gives nothing away.

### 4. Choose the rules

In the **Settings** tab:

- **Title and theme**: a neutral party look, or a Christmas look with snow and fairy lights.
- **Steps per image**: how many steps each photo takes to dissolve (10 is a good start).
- **Points**: **Earlier gives more** (the default) – the earlier the step, the more points – or 1 point per correct answer.
- **Answer time**: how long someone has to answer after buzzing, or manual if you want to judge yourself.
- Optional timers: a time limit per photo, and automatic stepping so you don't have to click.

### 5. Players

Players can make their own character on their phone when they join (on by default): name, a selfie that is cut out automatically, then clothes, a hat and something to hold. You can also make characters in advance in the **Players** tab.

### 6. Start the party

1. Press **Start presentation**. The game opens full screen on the TV or projector, with a big QR code, and the controls stay on the PC. If Windows is mirroring the screen, it switches to **Extend** by itself (like PowerPoint) and back to **Duplicate** when the presentation ends.
2. Everyone scans the QR code with their phone camera.
3. Phones join over plain http, so there is no warning. For the face photo they can use their own camera app, or the **Live camera** with the face guides: that opens in a new tab on the PC's HTTPS address, and the first time the phone warns that the connection is not private (tap **Advanced** and **Proceed** – it is your own PC).
4. Players make or pick their character and appear on screen.

### 7. Play

- Step through each photo with the arrow keys, a presentation clicker, or the buttons on the PC.
- When someone buzzes, their character jumps up on the big screen. Press **Correct** to give the points and reveal the photo, or **Wrong** to let the others buzz.
- Everyone gets one buzz per photo.
- Press **N** for the next photo. The scoreboard is always at the bottom, and the final screen crowns the winner.

Scores only last for one game night: they are not saved.

---

## Technical description

> **Warning: this project is 100% AI-generated and has not been reviewed by a human.** The code, the design and this README were written by an AI coding assistant from a user's instructions. It has been tried out at a family game night, but nobody has read through the code. Use it at your own risk, and don't expose the server to the internet.

- **Electron app** (`src/main/`). The PC window is the host console. The presentation opens in a second window on the projector display.
- **Local game server** (`src/main/server.ts`): Express and Socket.IO on port 3000, which holds the game state (slides, buzzer lock, timers, scores). Phones connect over plain http (the QR code). The same port also answers HTTPS, with a self-signed certificate made on first start, for the live camera view in the browser. Host actions are only accepted from the PC itself.
- **Languages**: English (default) and Norwegian. The page texts are in `src/web/i18n/en.ts` and `no.ts`, and the PC dialogs in `src/main/i18n.ts`. The choice is stored in the app data folder and sent to every page with the game state, so all screens switch together.
- **Web front ends** (`src/web/`, React and Vite): `console.html` (editor and presenter), `present.html` (projector) and `index.html` (phones).
- **Filter engine** (`src/web/filters/`): the 16 reveal effects are generated in the browser from (image, effect, seed, step), so no frames are stored.
- **Face cutout**: MediaPipe's selfie segmentation and face landmark models run offline on the PC (`src/web/public/models/`). Phones send their photo to the PC, so they never download the models.
- **Game files**: `.imgquiz` is a zip with `game.json`, the photos and the faces. Unsaved changes are kept in `%APPDATA%\Bildequiz\work\` and offered for recovery.
- Icons are from [Lucide](https://lucide.dev/).

### Development

```
npm install
npm run typecheck
npm run build
npm start
```

To build the Windows installer and portable exe yourself: `npm run dist` (the files end up in `release/`).

**Releases** are built by GitHub Actions (`.github/workflows/release.yml`): set the `version` in `package.json`, commit, then push a tag such as `git tag v1.1.0 && git push origin v1.1.0`. The workflow builds both exe files on Windows and attaches them to a GitHub release with that version.

To test without Electron: `npm run build`, then `GAME_PORT=3100 GAME_DIR=<game folder> GAME_PRESENT=1 node dist-main/main/standalone.js`, and open `http://localhost:3100/present.html` and `http://localhost:3100/` in a browser.
