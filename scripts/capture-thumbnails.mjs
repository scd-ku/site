import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const apps = JSON.parse(await fs.readFile(path.resolve('src/data/apps.generated.json'), 'utf8'));
const externalSourcePath = path.resolve('src/data/external-projects.source.json');
const externalGeneratedPath = path.resolve('src/data/external-projects.generated.json');
let externalProjects = [];
try { externalProjects = JSON.parse(await fs.readFile(externalSourcePath, 'utf8')); } catch {}
const projects = [...apps, ...externalProjects];
const outDir = path.resolve('public/screenshots');

const ochanomizuModelRules = [
  { names: ['偏光虫眼鏡'], year: 2025 },
  { names: ['風力発電'], year: 2023 },
  { names: ['滑車'], year: 2024 },
  { names: ['マクロレンズ'], year: 2025 },
  { names: ['マイクロバネばかり', 'マイクロばねばかり'], year: 2024 },
  { names: ['マイクロマイクロますコース', 'マイクロますコース', 'マイクロマイクロマウスコース', '魔イクロマイクロマウスコース'], year: 2025 },
  { names: ['ハンディフォグマシン'], year: 2018 },
  { names: ['細胞模型'], year: 2025 },
  { names: ['イーゼル'], year: 2025 },
  { names: ['ガルトンボード', 'Galton Board', 'Galton board'], year: 2025 },
  { names: ['電熱線による水のあたため', '電熱線による水の温め'], year: 2025 },
  { names: ['ガチャガチャ'], year: 2025 },
  { names: ['天秤キット', 'てんびんキット'], year: 2024 },
  { names: ['力学台車'], year: 2024 },
  { names: ['水源地'], year: 2024 }
];

const applyExternalMetadataRules = (app) => {
  if (app.kind !== 'tinkercad') return;
  const title = String(app.title || '').replace(/\s+/g, '');
  const rule = ochanomizuModelRules.find((item) =>
    item.names.some((name) => title.includes(name.replace(/\s+/g, '')))
  );
  if (!rule) return;
  app.year = rule.year;
  app.originNote = 'ochanomizu';
};
await fs.mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1040, height: 780 },
  reducedMotion: 'reduce'
});

// Resolve the actual model title from its own public page, not the
// platform's generic title. Do this before screenshots so a capture timeout
// does not discard successfully resolved names.
function normalizeModelTitle(value) {
  const title = String(value || '').trim()
    .replace(/^3D design\s+/i, '')
    .replace(/\s*[-|–—]\s*Tinkercad\s*$/i, '')
    .replace(/^Tinkercad\s*[-|–—]\s*/i, '').trim();
  if (!title || title.length > 180 ||
      /^(?:tinkercad(?: 3Dモデル)?|3D design|3D model|3Dモデル|Autodesk Tinkercad|untitled|loading|sign in|log in)$/i.test(title) ||
      /(?:access denied|page not found|something went wrong|just a moment|verify you are human|403 forbidden|404 not found|sign in to tinkercad|log in to tinkercad|free online 3d design)/i.test(title)) return '';
  return title;
}
async function resolveModelTitle(app) {
  const page = await context.newPage();
  try {
    for (const url of [app.url, app.captureUrl].filter(Boolean)) {
      try {
        const response = await page.goto(url, {waitUntil:'domcontentloaded',timeout:12000});
        if (!response?.ok()) continue;
        const id = app.slug.replace(/^tinkercad-/, '');
        if (!page.url().includes(id)) continue;
        const read = async () => page.evaluate(() => [
          document.querySelector('meta[property="og:title"]')?.content,
          document.querySelector('meta[name="twitter:title"]')?.content,
          ...Array.from(document.querySelectorAll('h1,[data-testid="design-title"],[data-testid="thing-title"]')).map(e=>e.textContent),
          ...Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap(e=>{
            try { const v=JSON.parse(e.textContent); return (Array.isArray(v)?v:[v]).filter(x=>/CreativeWork|3DModel|Product/i.test(String(x['@type']))).map(x=>x.name); } catch { return []; }
          }),
          document.title
        ]);
        for (let attempt=0;attempt<3;attempt++) {
          const candidates=await read();
          const title=candidates.map(normalizeModelTitle).find(Boolean);
          if (title) {
            app.title=title;
            if (app.descriptionAuto) app.description=title+' — Tinkercadで公開している3Dモデルです。';
            applyExternalMetadataRules(app);
            console.log('Model title resolved: '+app.slug+' => '+title);
            return;
          }
          await page.waitForTimeout(1000);
        }
      } catch (error) { console.warn('Title source unavailable: '+app.slug+' '+error.message); }
    }
    console.warn('Model title not verified; retaining existing catalog title: '+app.slug);
  } finally { await page.close(); }
}
const modelQueue=externalProjects.filter(app=>app.kind==='tinkercad');
await Promise.all(Array.from({length:Math.min(6,modelQueue.length)},async()=>{
  while(modelQueue.length) await resolveModelTitle(modelQueue.shift());
}));
if (externalProjects.length) await fs.writeFile(externalGeneratedPath, `${JSON.stringify(externalProjects,null,2)}\n`, 'utf8');

for (const app of projects) {
  const page = await context.newPage();
  try {
    if (app.kind === 'tinkercad') {
      // Use the saved title/description from the catalog and open the 3D
      // embed directly. Visiting the gallery page first and waiting for
      // several seconds per item made university builds needlessly slow.
      applyExternalMetadataRules(app);
      await page.goto(app.captureUrl || app.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(4000);
    } else {
      await page.goto(app.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForTimeout(900);
    }
    await page.evaluate(() => {
      document.documentElement.style.zoom = '1.10';
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(220);

    if (app.kind === 'tinkercad') {
      const viewers = page.locator('canvas, iframe');
      const count = await viewers.count();
      let bestIndex = -1;
      let bestArea = 0;
      for (let i = 0; i < count; i += 1) {
        const box = await viewers.nth(i).boundingBox().catch(() => null);
        if (!box) continue;
        const area = box.width * box.height;
        if (box.width > 280 && box.height > 220 && area > bestArea) {
          bestArea = area;
          bestIndex = i;
        }
      }
      if (bestIndex >= 0) {
        await viewers.nth(bestIndex).screenshot({
          path: path.join(outDir, `${app.slug}.jpg`),
          type: 'jpeg',
          quality: 88
        });
      } else {
        await page.screenshot({
          path: path.join(outDir, `${app.slug}.jpg`),
          type: 'jpeg',
          quality: 88,
          fullPage: false
        });
      }
    } else {
      await page.screenshot({
        path: path.join(outDir, `${app.slug}.jpg`),
        type: 'jpeg',
        quality: 84,
        fullPage: false
      });
    }
    console.log(`Captured ${app.slug}`);
  } catch (error) {
    console.warn(`Could not capture ${app.slug}: ${error.message}`);
  } finally {
    await page.close();
  }
}

await browser.close();

if (externalProjects.length) {
  await fs.writeFile(externalGeneratedPath, `${JSON.stringify(externalProjects, null, 2)}\n`, 'utf8');
}
