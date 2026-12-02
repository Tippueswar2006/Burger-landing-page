import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import AdmZip from 'adm-zip';

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, 'source');

const ROI = { x0: 1125, y0: 565, w: 71, h: 71 };

async function findAllZips(dir) {
  const results = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await findAllZips(full)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.zip')) {
      results.push(full);
    }
  }
  return results;
}

function estimateBoundaryBackground(roiRaw, width, height, channels, dx, dy) {
  const tx = dx / (width - 1);
  const ty = dy / (height - 1);
  const px = (ix, iy) => {
    const idx = (iy * width + ix) * channels;
    return [roiRaw[idx], roiRaw[idx + 1], roiRaw[idx + 2]];
  };
  const top = px(dx, 0);
  const bot = px(dx, height - 1);
  const left = px(0, dy);
  const right = px(width - 1, dy);
  const tl = px(0, 0);
  const tr = px(width - 1, 0);
  const bl = px(0, height - 1);
  const br = px(width - 1, height - 1);

  return [0, 1, 2].map(
    (c) =>
      (1 - ty) * top[c] +
      ty * bot[c] +
      (1 - tx) * left[c] +
      tx * right[c] -
      ((1 - tx) * (1 - ty) * tl[c] +
        tx * (1 - ty) * tr[c] +
        (1 - tx) * ty * bl[c] +
        tx * ty * br[c])
  );
}

async function extractRoiRaw(pngBuffer) {
  return sharp(pngBuffer)
    .extract({ left: ROI.x0, top: ROI.y0, width: ROI.w, height: ROI.h })
    .raw()
    .toBuffer({ resolveWithObject: true });
}

async function buildWatermarkMask(zipPaths) {
  // Use clean smooth-gradient frames from burger (frame 1) and mayo (mid frame)
  const samples = [];
  for (const zp of zipPaths) {
    const lower = zp.toLowerCase();
    if (lower.includes('burger') && lower.includes('levitating')) {
      const zip = new AdmZip(zp);
      const entries = zip
        .getEntries()
        .filter((e) => !e.isDirectory && /\.(png|jpe?g)$/i.test(e.entryName))
        .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));
      if (entries[0]) samples.push(await extractRoiRaw(entries[0].getData()));
    } else if (lower.includes('mayonnaise')) {
      const zip = new AdmZip(zp);
      const entries = zip
        .getEntries()
        .filter((e) => !e.isDirectory && /\.(png|jpe?g)$/i.test(e.entryName))
        .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));
      const mid = entries[Math.floor(entries.length / 2)];
      if (mid) samples.push(await extractRoiRaw(mid.getData()));
    }
  }

  if (samples.length === 0) {
    throw new Error('Could not find reference frames to measure watermark alpha mask.');
  }

  const mask = new Float32Array(ROI.w * ROI.h);
  for (let dy = 0; dy < ROI.h; dy++) {
    for (let dx = 0; dx < ROI.w; dx++) {
      let sumA = 0;
      let cnt = 0;
      for (const s of samples) {
        const ch = s.info.channels;
        const idx = (dy * ROI.w + dx) * ch;
        const bg = estimateBoundaryBackground(s.data, ROI.w, ROI.h, ch, dx, dy);
        for (let c = 0; c < 3; c++) {
          const denom = 255 - bg[c];
          if (denom > 50) {
            sumA += (s.data[idx + c] - bg[c]) / denom;
            cnt++;
          }
        }
      }
      let a = cnt > 0 ? sumA / cnt : 0;
      if (a < 0.025) a = 0;
      if (a > 0.55) a = 0.55;
      mask[dy * ROI.w + dx] = a;
    }
  }

  const edgeRing = new Uint8Array(ROI.w * ROI.h);
  for (let dy = 1; dy < ROI.h - 1; dy++) {
    for (let dx = 1; dx < ROI.w - 1; dx++) {
      const i = dy * ROI.w + dx;
      const a = mask[i];
      let hasZero = false;
      let hasStar = false;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const ny = dy + oy;
          const nx = dx + ox;
          if (ny < 0 || ny >= ROI.h || nx < 0 || nx >= ROI.w) continue;
          const na = mask[ny * ROI.w + nx];
          if (na <= 0.01) hasZero = true;
          if (na > 0.08) hasStar = true;
        }
      }
      if ((hasZero && hasStar) || (a > 0 && a < 0.25)) {
        edgeRing[i] = 1;
      }
    }
  }

  return { mask, edgeRing };
}

async function cleanFrameBuffer(inputBuf, mask, edgeRing) {
  const { data, info } = await sharp(inputBuf).raw().toBuffer({ resolveWithObject: true });
  if (info.width < ROI.x0 + ROI.w || info.height < ROI.y0 + ROI.h) {
    return inputBuf;
  }

  const out = Buffer.from(data);

  // 1. Inverse-alpha unblend on interior star pixels
  for (let dy = 0; dy < ROI.h; dy++) {
    for (let dx = 0; dx < ROI.w; dx++) {
      const mi = dy * ROI.w + dx;
      const a = mask[mi];
      if (a <= 0 || edgeRing[mi]) continue;
      const idx = ((ROI.y0 + dy) * info.width + (ROI.x0 + dx)) * info.channels;
      for (let c = 0; c < 3; c++) {
        const orig = (out[idx + c] - a * 255) / (1 - a);
        out[idx + c] = Math.max(0, Math.min(255, Math.round(orig)));
      }
    }
  }

  // 2. Harmonic diffusion on the 2px edgeRing only
  const work = new Float32Array(ROI.w * ROI.h * 3);
  for (let dy = 0; dy < ROI.h; dy++) {
    for (let dx = 0; dx < ROI.w; dx++) {
      const idx = ((ROI.y0 + dy) * info.width + (ROI.x0 + dx)) * info.channels;
      const wi = (dy * ROI.w + dx) * 3;
      work[wi] = out[idx];
      work[wi + 1] = out[idx + 1];
      work[wi + 2] = out[idx + 2];
    }
  }

  const neighbors = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

  for (let iter = 0; iter < 16; iter++) {
    for (let dy = 1; dy < ROI.h - 1; dy++) {
      for (let dx = 1; dx < ROI.w - 1; dx++) {
        const mi = dy * ROI.w + dx;
        if (!edgeRing[mi]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let weight = 0;
        for (const [ox, oy] of neighbors) {
          const ni = (dy + oy) * ROI.w + (dx + ox);
          const wt = edgeRing[ni] ? 0.5 : 1.5;
          r += work[ni * 3] * wt;
          g += work[ni * 3 + 1] * wt;
          b += work[ni * 3 + 2] * wt;
          weight += wt;
        }
        work[mi * 3] = r / weight;
        work[mi * 3 + 1] = g / weight;
        work[mi * 3 + 2] = b / weight;
      }
    }
  }

  for (let dy = 0; dy < ROI.h; dy++) {
    for (let dx = 0; dx < ROI.w; dx++) {
      const mi = dy * ROI.w + dx;
      if (!edgeRing[mi]) continue;
      const idx = ((ROI.y0 + dy) * info.width + (ROI.x0 + dx)) * info.channels;
      const wi = mi * 3;
      out[idx] = Math.max(0, Math.min(255, Math.round(work[wi])));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round(work[wi + 1])));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round(work[wi + 2])));
    }
  }

  return sharp(out, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  })
    .png({ compressionLevel: 6 })
    .toBuffer();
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

async function main() {
  const zipPaths = await findAllZips(SOURCE_DIR);
  console.log(`Found ${zipPaths.length} zip file(s):`);
  for (const zp of zipPaths) console.log(` - ${path.relative(ROOT, zp)}`);

  const { mask, edgeRing } = await buildWatermarkMask(zipPaths);
  console.log('Measured Gemini sparkle alpha mask.');

  for (const zp of zipPaths) {
    const rel = path.relative(ROOT, zp);
    console.log(`\nCleaning ${rel}...`);
    const srcZip = new AdmZip(zp);
    const entries = srcZip.getEntries();
    const outZip = new AdmZip();

    const results = new Array(entries.length);
    await processWithConcurrency(entries, 6, async (entry, idx) => {
      if (entry.isDirectory) {
        results[idx] = { entryName: entry.entryName, data: null, isDir: true };
        return;
      }
      const data = entry.getData();
      if (/\.(png|jpe?g|webp)$/i.test(entry.entryName)) {
        const cleaned = await cleanFrameBuffer(data, mask, edgeRing);
        results[idx] = { entryName: entry.entryName, data: cleaned, isDir: false };
      } else {
        results[idx] = { entryName: entry.entryName, data, isDir: false };
      }
    });

    for (const item of results) {
      if (item.isDir) continue;
      outZip.addFile(item.entryName, item.data);
    }

    const tmpPath = `${zp}.tmp`;
    outZip.writeZip(tmpPath);
    await fs.rename(tmpPath, zp);
    console.log(`Updated ${rel} (${results.filter((r) => !r.isDir).length} frames cleaned).`);
  }

  console.log('\nAll zip files cleaned!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
