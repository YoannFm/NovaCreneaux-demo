// Essai de la demo construite (dist/), dans Chromium : demarrage, entree en eleve et reservation, entree en
// administrateur et pages d'administration. Echoue a la moindre erreur de la page ou du site (code 500).
// npm run build, puis npm test. DEMO_BASE : meme valeur qu'a la construction.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.DEMO_BASE || '/NovaCreneaux-demo/';
const DIST = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.zip': 'application/zip' };

// Serveur statique, comme GitHub Pages : dist/ publie sous BASE
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith(BASE)) return res.writeHead(404).end();
  const file = normalize(join(DIST, path.slice(BASE.length) || 'index.html'));
  try {
    const body = await readFile(file.endsWith('/') ? file + 'index.html' : file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const demo = `http://localhost:${server.address().port}${BASE}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('script : ' + e.message));
page.on('response', (r) => { if (r.status() >= 500) errors.push(`${r.status()} : ${r.url()}`); });
const site = () => page.frameLocator('#site');

async function step(label, action) {
  const start = Date.now();
  await action();
  console.log(`ok  ${label} (${Date.now() - start} ms)`);
}

async function enterAs(role, expected) {
  await page.getByRole('button', { name: role, exact: true }).click();
  await site().getByText(expected).filter({ visible: true }).first().waitFor({ timeout: 30000 });
}

async function openInSite(path, expected) {
  await page.locator('#site').evaluate((frame, url) => new Promise((loaded) => {
    frame.addEventListener('load', loaded, { once: true });
    frame.src = url;
  }), demo + 'site' + path);
  await site().getByText(expected).filter({ visible: true }).first().waitFor({ timeout: 30000 });
}

try {
  await step('demarrage', async () => {
    await page.goto(demo);
    await page.locator('#site').waitFor({ state: 'visible', timeout: 120000 });
  });
  await step('entree en eleve', () => enterAs('élève', 'Léa Dubois'));
  await step('reservation', async () => {
    await openInSite('/reserver', 'CDI');
    await site().getByText('Demain').click(); // aujourd'hui, les creneaux peuvent etre passes
    await site().locator('button.slot-btn.can-book').filter({ visible: true }).first().click();
    await site().locator('.alert-success, .toast, [role=alert]').first().waitFor({ timeout: 30000 });
  });
  await step('mes reservations', () => openInSite('/mes-reservations', 'Annuler'));
  await step('entree en administrateur', () => enterAs('administrateur', 'Tableau de bord'));
  if (await site().getByText('ne tourne pas').count()) errors.push('tableau de bord : tache planifiee dite arretee');
  for (const [path, text] of [['/admin/users', 'Léa Dubois'], ['/admin/reservations', 'CDI'], ['/admin/resources', 'Salle informatique'], ['/admin/settings/general', 'Paramètres']]) {
    await step(path, () => openInSite(path, text));
  }
} catch (error) {
  errors.push(error.message);
  await page.screenshot({ path: 'demo-echec.png' });
} finally {
  await browser.close();
  server.close();
}

if (errors.length) {
  console.error('ECHEC\n' + errors.join('\n'));
  process.exit(1);
}
console.log('Demo verifiee.');
