// Runs only the game server (no Electron windows), for testing:
//   GAME_PORT=3100 GAME_DIR=<game folder> [GAME_PRESENT=1] [GAME_CERT_DIR=<dir>] node dist-main/main/standalone.js
// With GAME_PRESENT=1 it starts presenting <GAME_DIR>/game.json right away.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { startServer } from './server';
import { normalizeGame } from '../shared/game';

// Certificate for phones (https): GAME_CERT_DIR, or a folder in the temp directory.
void startServer(process.env.GAME_CERT_DIR || path.join(os.tmpdir(), 'bildequiz-cert')).then((server) => {
  // GAME_LANG=no for Norwegian (default English).
  if (process.env.GAME_LANG === 'no') server.setLang('no');
  const dir = process.env.GAME_DIR;
  if (!dir) return;
  server.setGameDir(dir);
  if (process.env.GAME_PRESENT) {
    const game = normalizeGame(JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8')));
    server.startPresentation(game);
  }
});
