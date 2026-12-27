#!/usr/bin/env node
/**
 * Upload self-hosted chapter images + generated manifest.json to the
 * Supabase Storage bucket `watch-comics` for the native Donut Watch Reader.
 *
 * Usage:
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "..."
 *   node scripts/upload-watch-comic-chapters.mjs <cmId> <localChaptersDir>
 *
 * Expected local directory layout:
 *   <localChaptersDir>/
 *     ch-1/
 *       001.webp
 *       002.webp
 *     ch-2/
 *       001.jpg
 */
import fs from "node:fs";
import path from "node:path";

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://qigzqfntaokxnsfcejiy.supabase.co").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BUCKET = "watch-comics";
const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".json": "application/json",
};

const [cmId, rootDir] = process.argv.slice(2);
if (!cmId || !rootDir) {
  console.error("Usage: SUPABASE_SERVICE_ROLE_KEY=... node scripts/upload-watch-comic-chapters.mjs <cmId> <localChaptersDir>");
  process.exit(1);
}
if (!SERVICE_KEY) {
  console.error("Missing SUPABASE_SERVICE_ROLE_KEY environment variable.");
  process.exit(1);
}
if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) {
  console.error(`Directory not found: ${rootDir}`);
  process.exit(1);
}

async function uploadObject(objectPath, body, contentType) {
  const safePath = objectPath.split("/").map(encodeURIComponent).join("/");
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${safePath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${SERVICE_KEY}`,
      apikey: SERVICE_KEY,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body,
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    throw new Error(`Upload failed (${r.status}) for ${objectPath}: ${txt}`);
  }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const chDirs = fs.readdirSync(rootDir, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort((a, b) => collator.compare(a, b));

if (!chDirs.length) {
  console.error("No chapter subdirectories found.");
  process.exit(1);
}

const chapters = [];
for (let i = 0; i < chDirs.length; i++) {
  const dirName = chDirs[i];
  const fullDir = path.join(rootDir, dirName);
  const numMatch = dirName.match(/(\d+(?:\.\d+)?)/);
  const num = numMatch ? Number(numMatch[1]) : i + 1;
  const files = fs.readdirSync(fullDir, { withFileTypes: true })
    .filter(f => f.isFile() && MIME[path.extname(f.name).toLowerCase()] && path.extname(f.name).toLowerCase() !== ".json")
    .map(f => f.name)
    .sort((a, b) => collator.compare(a, b));

  if (!files.length) continue;
  const pages = [];
  for (const file of files) {
    const rel = `${dirName}/${file}`;
    const ext = path.extname(file).toLowerCase();
    const buf = fs.readFileSync(path.join(fullDir, file));
    await uploadObject(`${cmId}/${rel}`, buf, MIME[ext]);
    pages.push(rel);
    console.log(`Uploaded ${cmId}/${rel}`);
  }
  chapters.push({
    num,
    title: `Chapter ${num}`,
    pages,
  });
}

chapters.sort((a, b) => a.num - b.num);
const manifest = {
  cmId,
  updatedAt: new Date().toISOString(),
  chapters,
};
await uploadObject(`${cmId}/manifest.json`, Buffer.from(JSON.stringify(manifest, null, 2)), "application/json");
console.log(`Done! Uploaded ${chapters.length} chapter(s) + ${cmId}/manifest.json to ${BUCKET}.`);
