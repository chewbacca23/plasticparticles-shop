#!/usr/bin/env node
/**
 * Watch ~/Desktop/TNSS fresh pics and put each new ride picture into the
 * home startup pics on thenewsoulsearchersblog.
 *
 * The live opener already leads with the newest ride cover (cap six). A
 * dropped file becomes that cover: a short ride, the JPEG in public/stories,
 * then the same merge as `npm run photos:startup-pics`. Christoph's ride
 * file is never written. The Plastic Particles shop remote is never pushed.
 *
 *   npm run photos:pickup-startup
 *
 * Env (tests and the launchd job):
 *   TNSS_FRESH_PICS   drop folder (default: ~/Desktop/TNSS fresh pics)
 *   TNSS_BLOG_DIR     live blog clone
 *   TNSS_STATE        seen-file ledger
 *   TNSS_PUSH=0       commit locally, do not push
 *   TNSS_SKIP_FETCH=1 use TNSS_BLOG_DIR as-is (no clone, no fetch)
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLOG_URL = 'https://github.com/chewbacca23/thenewsoulsearchersblog.git';
const CHRISTOPH = 'src/content/stories/christoph-my-mate-from-cologne.md';
const DROP = process.env.TNSS_FRESH_PICS
  || path.join(os.homedir(), 'Desktop', 'TNSS fresh pics');
const BLOG = process.env.TNSS_BLOG_DIR
  || path.join(os.homedir(), 'Library', 'Application Support', 'SoulSearchers', 'startup-pics-blog');
const STATE = process.env.TNSS_STATE
  || path.join(os.homedir(), 'Library', 'Application Support', 'SoulSearchers', 'startup-pics-seen.json');
const PUSH = process.env.TNSS_PUSH !== '0';
const SKIP_FETCH = process.env.TNSS_SKIP_FETCH === '1';
const GIT = '/usr/bin/git';
const SIPS = '/usr/bin/sips';
const NODE = process.execPath;
const PHOTO_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.tif', '.tiff', '.gif']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function log(message) {
  console.log(`startup-pics: ${message}`);
}

function git(args, cwd) {
  try {
    return execFileSync(GIT, args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    }).trim();
  } catch (error) {
    const stderr = error.stderr ? String(error.stderr).trim() : '';
    throw new Error(stderr || error.message || 'git failed');
  }
}

function christophHash(blogDir) {
  const file = path.join(blogDir, CHRISTOPH);
  if (!existsSync(file)) return '';
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function assertChristophUntouched(blogDir, before) {
  const after = christophHash(blogDir);
  if (before !== after) {
    throw new Error('refusing to continue: Christoph’s ride file changed');
  }
}

function assertSafeBlog(blogDir) {
  const resolved = path.resolve(blogDir);
  if (resolved === path.resolve(repoRoot)) {
    throw new Error('refusing to write startup pics into the working checkout');
  }
  if (!existsSync(path.join(resolved, '.git'))) return;
  let remote = '';
  try {
    remote = git(['remote', 'get-url', 'origin'], resolved);
  } catch {
    if (SKIP_FETCH) return;
    throw new Error('blog checkout has no origin');
  }
  if (remote.includes('plasticparticles-shop')) {
    throw new Error('refusing to touch the Plastic Particles shop');
  }
  if (!remote.includes('thenewsoulsearchersblog')) {
    throw new Error('refusing to push startup pics anywhere but thenewsoulsearchersblog');
  }
}

function ensureIdentity(blogDir) {
  let name = '';
  let email = '';
  try {
    name = git(['config', '--get', 'user.name'], blogDir);
    email = git(['config', '--get', 'user.email'], blogDir);
  } catch {
    name = '';
    email = '';
  }
  if (name && email) return;
  let source = '';
  try {
    source = git(['log', '-1', '--format=%an%x1f%ae'], blogDir);
  } catch {
    source = '';
  }
  if (!source.includes('\x1f')) {
    try {
      source = git(['-C', '/Users/henrikkurschner/thenewsoulsearchers', 'log', '-1', '--format=%an%x1f%ae']);
    } catch {
      source = '';
    }
  }
  const [fallbackName, fallbackEmail] = source.split('\x1f');
  if (!fallbackName || !fallbackEmail) {
    throw new Error('git has no author name for the startup-pics commit');
  }
  git(['config', 'user.name', fallbackName], blogDir);
  git(['config', 'user.email', fallbackEmail], blogDir);
}

function ensureBlog(blogDir) {
  if (SKIP_FETCH) {
    if (!existsSync(path.join(blogDir, 'src/content/settings/home.json'))) {
      throw new Error(`no home.json in ${blogDir}`);
    }
    assertSafeBlog(blogDir);
    ensureIdentity(blogDir);
    return;
  }
  if (!existsSync(path.join(blogDir, '.git'))) {
    if (existsSync(blogDir)) {
      throw new Error(`refusing to clone into a non-empty folder: ${blogDir}`);
    }
    execFileSync(GIT, ['clone', '--branch', 'main', '--single-branch', BLOG_URL, blogDir], {
      stdio: 'inherit',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
    });
  }
  assertSafeBlog(blogDir);
  ensureIdentity(blogDir);
  // A depth-1 fetch makes the new tip a root with no parent, so git cannot
  // fast-forward onto later CMS saves. Keep the full main history.
  if (existsSync(path.join(blogDir, '.git', 'shallow'))) {
    git(['fetch', '--unshallow', 'origin'], blogDir);
  } else {
    git(['fetch', 'origin', 'main'], blogDir);
  }
  const head = git(['rev-parse', 'HEAD'], blogDir);
  const upstream = git(['rev-parse', 'origin/main'], blogDir);
  if (head === upstream) return;
  const counts = git(['rev-list', '--left-right', '--count', 'HEAD...origin/main'], blogDir);
  const [ahead, behind] = counts.split(/\s+/).map((n) => Number(n));
  if (ahead === 0 && behind > 0) {
    git(['merge', '--ff-only', 'origin/main'], blogDir);
    return;
  }
  if (behind === 0) return;
  try {
    git(['rebase', 'origin/main'], blogDir);
  } catch (error) {
    try {
      git(['rebase', '--abort'], blogDir);
    } catch {
      // already clean
    }
    throw new Error(`could not rebase onto live main: ${error.message || error}`);
  }
}

async function loadState() {
  try {
    const raw = await readFile(STATE, 'utf8');
    const data = JSON.parse(raw);
    if (data && typeof data === 'object' && data.files && typeof data.files === 'object') return data;
  } catch {
    // first run
  }
  return { files: {}, lastError: '', lastErrorAt: 0 };
}

async function saveState(state) {
  await mkdir(path.dirname(STATE), { recursive: true });
  await writeFile(STATE, `${JSON.stringify(state, null, 2)}\n`);
}

function fileKey(file, st) {
  return `${path.basename(file)}:${st.size}:${Math.round(st.mtimeMs)}`;
}

function berlinParts(date) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((part) => [part.type, part.value]));
  if (parts.hour === '24') parts.hour = '00';
  const wall = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const offsetMin = Math.round((wall - date.getTime()) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return {
    iso: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${off}`,
    compact: `${parts.year}${parts.month}${parts.day}-${parts.hour}${parts.minute}${parts.second}`,
    label: `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.hour}:${parts.minute}`,
  };
}

function yamlString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;
}

function cleanBase(name) {
  return path.basename(name, path.extname(name)).replace(/[^\w.-]+/g, ' ').trim().slice(0, 80);
}

async function listDrops() {
  await mkdir(DROP, { recursive: true });
  const entries = await readdir(DROP, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.')) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!PHOTO_EXT.has(ext)) continue;
    const full = path.join(DROP, entry.name);
    const st = statSync(full);
    if (st.size < 32 || st.size > 80 * 1024 * 1024) continue;
    if (Date.now() - st.mtimeMs < 3000) continue;
    files.push({ full, name: entry.name, st });
  }
  files.sort((a, b) => a.st.mtimeMs - b.st.mtimeMs || a.name.localeCompare(b.name));
  return files;
}

function shrinkToJpeg(src, dest) {
  const run = (edge, quality) => {
    execFileSync(SIPS, [
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', String(quality),
      '--resampleHeightWidthMax', String(edge),
      src,
      '--out', dest,
    ], { stdio: 'pipe' });
  };
  run(3200, 80);
  let edge = 3200;
  let quality = 76;
  while (statSync(dest).size > 900_000 && (quality > 52 || edge > 1600)) {
    if (quality > 52) quality -= 8;
    else edge -= 400;
    run(edge, quality);
  }
  if (statSync(dest).size > 950_000) {
    throw new Error(`${path.basename(src)} is still over the 1 MB editor limit`);
  }
}

async function uniqueSlug(blogDir, compact) {
  let slug = `ride-photo-${compact}`;
  let n = 2;
  while (
    existsSync(path.join(blogDir, 'src/content/stories', `${slug}.md`))
    || existsSync(path.join(blogDir, 'public/stories', `${slug}.jpeg`))
  ) {
    slug = `ride-photo-${compact}-${n}`;
    n += 1;
  }
  if (slug.includes('christoph')) throw new Error('refusing a slug that names Christoph’s ride');
  return slug;
}

async function writeRide(blogDir, slug, photoPath, stamp, sourceName) {
  const storyPath = path.join(blogDir, 'src/content/stories', `${slug}.md`);
  if (path.basename(storyPath) === 'christoph-my-mate-from-cologne.md') {
    throw new Error('refusing to write Christoph’s ride');
  }
  const title = `Ride photo ${stamp.label}`;
  const from = cleanBase(sourceName);
  const description = from ? `Ride photo from ${from}.` : 'A ride photo.';
  const body = `---
title: ${yamlString(title)}
headline: ${yamlString(title)}
description: ${yamlString(description)}
pubDate: ${yamlString(stamp.iso)}
cover: ${photoPath}
gallery:
  - ${photoPath}
draft: false
order: 0
---

A ride photo.
`;
  await writeFile(storyPath, body, { flag: 'wx' });
}

function syncHome(blogDir) {
  execFileSync(NODE, [path.join(repoRoot, 'scripts/sync-ride-startup-pics.mjs')], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: { ...process.env, TNSS_CONTENT_ROOT: blogDir },
  });
}

function stagedPaths(blogDir) {
  const out = git(['diff', '--cached', '--name-only'], blogDir);
  return out ? out.split('\n').filter(Boolean) : [];
}

function commitNew(blogDir, added) {
  git(['add', '--', ...added, 'src/content/settings/home.json'], blogDir);
  const staged = stagedPaths(blogDir);
  for (const name of staged) {
    if (name.includes('christoph')) throw new Error(`refusing to commit ${name}`);
    const allowed = name === 'src/content/settings/home.json'
      || (name.startsWith('public/stories/ride-photo-') && name.endsWith('.jpeg'))
      || (name.startsWith('src/content/stories/ride-photo-') && name.endsWith('.md'));
    if (!allowed) throw new Error(`refusing to commit ${name}`);
  }
  if (!staged.length) return false;
  git(['commit', '-m', 'Add a ride photo to the home startup pics'], blogDir);
  return true;
}

function pushBlog(blogDir) {
  if (!PUSH) return;
  if (!existsSync(path.join(blogDir, '.git'))) return;
  assertSafeBlog(blogDir);
  const ahead = Number(git(['rev-list', '--count', 'origin/main..HEAD'], blogDir) || '0');
  if (!ahead) return;
  execFileSync(GIT, ['push', 'origin', 'HEAD:main'], {
    cwd: blogDir,
    stdio: 'inherit',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
  log('pushed to thenewsoulsearchersblog main');
}

function rememberError(state, error) {
  const message = String(error && error.message ? error.message : error).split('\n')[0];
  const now = Date.now();
  if (state.lastError === message && now - Number(state.lastErrorAt || 0) < 15 * 60 * 1000) return;
  state.lastError = message;
  state.lastErrorAt = now;
  console.error(`startup-pics: ${message}`);
}

async function moveToPicked(file) {
  const picked = path.join(DROP, 'picked');
  await mkdir(picked, { recursive: true });
  let dest = path.join(picked, path.basename(file));
  if (existsSync(dest)) {
    const stamp = Date.now();
    const ext = path.extname(file);
    const base = path.basename(file, ext);
    dest = path.join(picked, `${base}-${stamp}${ext}`);
  }
  await rename(file, dest);
}

function undoPartial(blogDir, slug) {
  const story = path.join(blogDir, 'src/content/stories', `${slug}.md`);
  const photo = path.join(blogDir, 'public/stories', `${slug}.jpeg`);
  try {
    // HEAD, not the index. A staged home.json would otherwise survive checkout --.
    git(['checkout', 'HEAD', '--', 'src/content/settings/home.json'], blogDir);
  } catch {
    // no commit yet, or home.json was never tracked
  }
  if (existsSync(story)) unlinkSync(story);
  if (existsSync(photo)) unlinkSync(photo);
  try {
    git(['reset', '-q'], blogDir);
  } catch {
    // nothing staged
  }
}

async function main() {
  const state = await loadState();
  const drops = await listDrops();
  const pending = [];
  for (const file of drops) {
    const key = fileKey(file.full, file.st);
    if (state.files[key]) {
      await moveToPicked(file.full);
      continue;
    }
    pending.push(file);
  }
  let ahead = false;
  if (!SKIP_FETCH && existsSync(path.join(BLOG, '.git'))) {
    try {
      ensureBlog(BLOG);
      ahead = Number(git(['rev-list', '--count', 'origin/main..HEAD'], BLOG) || '0') > 0;
    } catch (error) {
      rememberError(state, error);
      await saveState(state);
      if (!pending.length) return;
    }
  }
  if (!pending.length) {
    if (ahead && PUSH) {
      try {
        pushBlog(BLOG);
        state.lastError = '';
      } catch (error) {
        rememberError(state, error);
      }
      await saveState(state);
    }
    return;
  }

  ensureBlog(BLOG);
  const before = christophHash(BLOG);
  let index = 0;
  for (const file of pending) {
    const key = fileKey(file.full, file.st);
    const stamp = berlinParts(new Date(Date.now() + index * 1000));
    index += 1;
    const slug = await uniqueSlug(BLOG, stamp.compact);
    const photoPath = `/stories/${slug}.jpeg`;
    const dest = path.join(BLOG, 'public/stories', `${slug}.jpeg`);
    let committed = false;
    try {
      await mkdir(path.dirname(dest), { recursive: true });
      shrinkToJpeg(file.full, dest);
      await writeRide(BLOG, slug, photoPath, stamp, file.name);
      assertChristophUntouched(BLOG, before);
      syncHome(BLOG);
      assertChristophUntouched(BLOG, before);
      committed = commitNew(BLOG, [
        `public/stories/${slug}.jpeg`,
        `src/content/stories/${slug}.md`,
      ]);
      if (!committed) throw new Error('startup pic was not committed');
      assertChristophUntouched(BLOG, before);
      state.files[key] = { slug, photo: photoPath, at: stamp.iso };
      await saveState(state);
      log(`${file.name} → ${photoPath}`);
      await moveToPicked(file.full);
    } catch (error) {
      if (!committed) undoPartial(BLOG, slug);
      throw error;
    }
  }
  if (PUSH) pushBlog(BLOG);
  state.lastError = '';
  await saveState(state);
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch(async (error) => {
    try {
      const state = await loadState();
      rememberError(state, error);
      await saveState(state);
    } catch {
      console.error(`startup-pics: ${error.message || error}`);
    }
    process.exit(1);
  });
