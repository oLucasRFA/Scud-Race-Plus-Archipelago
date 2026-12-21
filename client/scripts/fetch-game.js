#!/usr/bin/env node
/*
 * fetch-game.js — Downloads the Scud Race Plus web version (oLucasRFA/scudrace-plus-web,
 * Apache-2.0) into client/game, pinned to the commit defined in game-source.json.
 *
 * It does NOT download any ROM: the player picks their own scudplus.zip inside the game.
 *
 * Usage:
 *   node scripts/fetch-game.js            # download if not present yet
 *   node scripts/fetch-game.js --force    # delete and download again
 *   node scripts/fetch-game.js --ref main # use another branch/commit
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEST = path.join(ROOT, 'game');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'game-source.json'), 'utf8'));

// Command-line arguments
const args = process.argv.slice(2);
const force = args.includes('--force');
const refIdx = args.indexOf('--ref');
const ref = refIdx >= 0 ? args[refIdx + 1] : cfg.ref;

function git(...a) {
  execFileSync('git', a, { stdio: 'inherit' });
}

function main() {
  // Git is required to clone the upstream repository.
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
  } catch (_) {
    console.error('Git not found on PATH. Install it from https://git-scm.com/ and try again.');
    process.exit(1);
  }

  if (fs.existsSync(DEST)) {
    if (!force) {
      console.log(`Already exists: ${DEST}\nUse --force to download again.`);
      return;
    }
    fs.rmSync(DEST, { recursive: true, force: true });
  }

  // Fetch only the pinned revision. A full clone downloads history that the
  // desktop client never uses and is repeated by CI on clean runners.
  console.log(`Fetching ${cfg.repo} at ${ref || 'default HEAD'} ...`);
  fs.mkdirSync(DEST, { recursive: true });
  try {
    git('init', DEST);
    git('-C', DEST, 'remote', 'add', 'origin', cfg.repo);
    if (ref) git('-C', DEST, 'fetch', '--depth', '1', 'origin', ref);
    else git('-C', DEST, 'fetch', '--depth', '1', 'origin', 'HEAD');
    git('-C', DEST, 'checkout', '--detach', 'FETCH_HEAD');
  } catch (error) {
    fs.rmSync(DEST, { recursive: true, force: true });
    throw error;
  }

  // Sanity check: the files the client relies on, and the license files.
  const must = ['index.html', 'engine-worker.js', 'scudplus.js', 'LICENSE', 'NOTICE'];
  const missing = must.filter((f) => !fs.existsSync(path.join(DEST, f)));
  if (missing.length) console.error(`Warning: expected files missing: ${missing.join(', ')}`);

  console.log('\nDone! Reminder: no ROM is included. Use your own dump of the MAME "scudplus" set.');
}

main();
