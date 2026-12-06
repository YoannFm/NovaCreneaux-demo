// Page de la demo : lance PHP dans un worker, relaie vers lui les requetes du site interceptees par le service
// worker (sw.js), et propose d'entrer avec un compte de demonstration.
import { DEMO_PASSWORD } from './accounts.js';

const base = import.meta.env.BASE_URL; // ex. /NovaCreneaux-demo/
const siteBase = base + 'site';
const status = document.getElementById('status');
const frame = document.getElementById('site');
const php = new Worker(new URL('./php-worker.js', import.meta.url), { type: 'module' });

/** Appel au worker PHP : promesse de sa reponse. */
let nextId = 0;
const waiting = new Map();
function call(type, payload = {}, transfer = []) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    php.postMessage({ type, id, ...payload }, transfer);
  });
}
php.addEventListener('message', ({ data }) => {
  if (data.type === 'progress') {
    status.textContent = data.text;
  } else if (waiting.has(data.id)) {
    const { resolve, reject } = waiting.get(data.id);
    waiting.delete(data.id);
    data.error ? reject(new Error(data.error)) : resolve(data.result);
  }
});

const booted = call('boot', { siteUrl: location.origin + siteBase, zipUrl: base + 'app.zip' });

navigator.serviceWorker.addEventListener('message', async (event) => {
  if (event.data?.type !== 'request') return;
  const { request } = event.data;
  try {
    await booted;
    const response = await call('request', { request }, [request.body]);
    event.ports[0].postMessage(response, [response.body]);
  } catch (error) {
    const body = new TextEncoder().encode(String(error)).buffer;
    event.ports[0].postMessage({ status: 500, headers: {}, body }, [body]);
  }
});

/** Charge une page du site dans le cadre et attend son affichage. */
function open(path) {
  return new Promise((resolve) => {
    frame.addEventListener('load', resolve, { once: true });
    frame.src = siteBase + path;
  });
}

/** Ferme la session en cours, remplit et envoie le formulaire de connexion du site, puis ouvre la page home. */
async function signIn(email, home) {
  await call('signOut');
  await open('/login');
  const form = frame.contentDocument.querySelector('input[name="email"]')?.form;
  if (!form) return; // page de connexion personnalisee sans formulaire : la personne se connecte elle-meme
  form.elements.email.value = email;
  form.elements.password.value = DEMO_PASSWORD;
  const signedIn = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  form.requestSubmit();
  await signedIn;
  if (home) await open(home);
}

const buttons = document.querySelectorAll('.bar button[data-email]');
buttons.forEach((button) => button.addEventListener('click', async () => {
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await signIn(button.dataset.email, button.dataset.home);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}));

try {
  await navigator.serviceWorker.register(base + 'sw.js', { scope: base });
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    location.reload(); // premiere visite : la page doit etre controlee par le service worker
  } else {
    await booted;
    status.hidden = true;
    frame.hidden = false;
    await open('/');
  }
} catch (error) {
  status.textContent = "La démo n'a pas pu démarrer : " + error.message;
}
