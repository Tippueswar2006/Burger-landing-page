import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import AdmZip from 'adm-zip';

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, 'source');
const PUBLIC_DIR = path.join(ROOT, 'public');

const FRAME_CONFIGS = [
  {
    name: 'mayo',
    candidates: [
      path.join(SOURCE_DIR, 'mayo-frames'),
      path.join(SOURCE_DIR, 'mayo frame', 'Mayonnaise_falling_down_page_slowly_1420991e_t0-5-ezgif-split.zip'),
    ],
  },
  {
    name: 'burger',
    candidates: [
      path.join(SOURCE_DIR, 'burger-frames'),
      path.join(SOURCE_DIR, 'burger frame', 'Cheeseburger_layers_levitating_a_ca103e26-ezgif-split.zip'),
    ],
  },
  {
    name: 'fire',
    candidates: [
      path.join(SOURCE_DIR, 'fire-frames'),
      path.join(SOURCE_DIR, 'fire frame', 'Burger_patties_revealed_by_fire_9967fa31-ezgif-split.zip'),
    ],
  },
];

async function exists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureCleanDir(dirPath) {
  await fs.rm(dirPath, { recursive: true, force: true });
  await fs.mkdir(dirPath, { recursive: true });
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sortNumericNames(names) {
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

async function readFrameBuffers(candidatePath) {
  const stat = await fs.stat(candidatePath);
  if (stat.isDirectory()) {
    const entries = await fs.readdir(candidatePath);
    const pngs = sortNumericNames(entries.filter((f) => /\.(png|jpe?g|webp)$/i.test(f)));
    return pngs.map((name) => ({
      name,
      getBuffer: () => fs.readFile(path.join(candidatePath, name)),
    }));
  }

  if (candidatePath.toLowerCase().endsWith('.zip')) {
    const zip = new AdmZip(candidatePath);
    const entries = zip
      .getEntries()
      .filter((e) => !e.isDirectory && /\.(png|jpe?g|webp)$/i.test(e.entryName));
    entries.sort((a, b) =>
      a.entryName.localeCompare(b.entryName, undefined, { numeric: true, sensitivity: 'base' })
    );
    return entries.map((entry) => ({
      name: entry.entryName,
      getBuffer: async () => entry.getData(),
    }));
  }

  return [];
}

async function processWithConcurrency(items, concurrency, fn) {
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

async function optimizeFrames() {
  let totalFullBytes = 0;
  let totalSmBytes = 0;
  const summary = [];

  for (const cfg of FRAME_CONFIGS) {
    let sourcePath = null;
    for (const candidate of cfg.candidates) {
      if (await exists(candidate)) {
        sourcePath = candidate;
        break;
      }
    }

    if (!sourcePath) {
      console.warn(`[warn] No source found for "${cfg.name}" frames.`);
      continue;
    }

    const frames = await readFrameBuffers(sourcePath);
    const outFull = path.join(PUBLIC_DIR, 'frames', cfg.name);
    const outSm = path.join(PUBLIC_DIR, 'frames', `${cfg.name}-sm`);
    await ensureCleanDir(outFull);
    await ensureCleanDir(outSm);

    let setFullBytes = 0;
    let setSmBytes = 0;

    await processWithConcurrency(frames, 6, async (frame, idx) => {
      const fileName = `f${String(idx + 1).padStart(3, '0')}.webp`;
      const inputBuf = await frame.getBuffer();

      const fullBuf = await sharp(inputBuf)
        .resize({ width: 1280, withoutEnlargement: true })
        .webp({ quality: 72, effort: 4 })
        .toBuffer();

      const smBuf = await sharp(inputBuf)
        .resize({ width: 640, withoutEnlargement: true })
        .webp({ quality: 72, effort: 4 })
        .toBuffer();

      await Promise.all([
        fs.writeFile(path.join(outFull, fileName), fullBuf),
        fs.writeFile(path.join(outSm, fileName), smBuf),
      ]);

      setFullBytes += fullBuf.length;
      setSmBytes += smBuf.length;
    });

    totalFullBytes += setFullBytes;
    totalSmBytes += setSmBytes;
    summary.push({
      set: cfg.name,
      frames: frames.length,
      fullMB: formatMB(setFullBytes),
      smMB: formatMB(setSmBytes),
      totalMB: formatMB(setFullBytes + setSmBytes),
    });
  }

  return { summary, totalFullBytes, totalSmBytes };
}

async function optimizeGallery() {
  const galleryDir = path.join(SOURCE_DIR, 'gallery');
  if (!(await exists(galleryDir))) {
    return { found: false, count: 0, totalBytes: 0 };
  }

  const files = sortNumericNames(
    (await fs.readdir(galleryDir)).filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
  );
  if (files.length === 0) {
    return { found: false, count: 0, totalBytes: 0 };
  }

  const outDir = path.join(PUBLIC_DIR, 'gallery');
  await ensureCleanDir(outDir);

  let totalBytes = 0;
  for (let i = 0; i < files.length; i++) {
    const num = String(i + 1).padStart(2, '0');
    const inputPath = path.join(galleryDir, files[i]);

    const lgBuf = await sharp(inputPath)
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    const smBuf = await sharp(inputPath)
      .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();

    await Promise.all([
      fs.writeFile(path.join(outDir, `${num}.webp`), lgBuf),
      fs.writeFile(path.join(outDir, `${num}-sm.webp`), smBuf),
    ]);
    totalBytes += lgBuf.length + smBuf.length;
  }

  return { found: true, count: files.length, totalBytes };
}

async function optimizeFinal() {
  const candidates = [
    path.join(SOURCE_DIR, 'final.jpg'),
    path.join(SOURCE_DIR, 'final.jpeg'),
    path.join(SOURCE_DIR, 'final.png'),
  ];

  let src = null;
  for (const c of candidates) {
    if (await exists(c)) {
      src = c;
      break;
    }
  }
  if (!src) {
    return { found: false, bytes: 0 };
  }

  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  const outBuf = await sharp(src)
    .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  await fs.writeFile(path.join(PUBLIC_DIR, 'final.webp'), outBuf);
  return { found: true, bytes: outBuf.length };
}

async function main() {
  console.log('Starting Phase 0 WebP asset optimization...');
  const frameReport = await optimizeFrames();
  const galleryReport = await optimizeGallery();
  const finalReport = await optimizeFinal();

  console.log('\n=== Frame Optimization Report ===');
  console.table(frameReport.summary);

  const combinedFrameBytes = frameReport.totalFullBytes + frameReport.totalSmBytes;
  console.log(`Frames (1280px): ${formatMB(frameReport.totalFullBytes)}`);
  console.log(`Frames (640px):  ${formatMB(frameReport.totalSmBytes)}`);
  console.log(`All frames total: ${formatMB(combinedFrameBytes)} (target < 30 MB)`);

  console.log('\n=== Static Image Report ===');
  if (galleryReport.found) {
    console.log(`Gallery: ${galleryReport.count} images -> ${formatMB(galleryReport.totalBytes)}`);
  } else {
    console.log('Gallery: [missing] source/gallery/ not found yet.');
  }

  if (finalReport.found) {
    console.log(`Final:   public/final.webp -> ${formatMB(finalReport.bytes)}`);
  } else {
    console.log('Final:   [missing] source/final.jpg not found yet.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
