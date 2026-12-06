// PHP du site, dans le navigateur : l'archive du site est extraite en memoire, puis une requete a la fois.
import { loadWebRuntime } from '@php-wasm/web';
import { HttpCookieStore, PHP, PHPRequestHandler } from '@php-wasm/universal';

const HEARTBEAT = '/app/storage/app/scheduler-heartbeat';
/** Cookies du site, gardes par le worker (le navigateur ne les voit pas) ; clear() deconnecte. */
class DemoCookies extends HttpCookieStore {
  clear() { this.cookies = {}; }
}

let php;
let handler;
const cookies = new DemoCookies();
let queue = Promise.resolve();

// no-cache : le navigateur redemande l'archive a chaque ouverture (reponse 304 si elle n'a pas change) ; sinon il
// gardait jusqu'a 10 minutes celle d'avant une nouvelle version
async function boot({ siteUrl, zipUrl }) {
  postMessage({ type: 'progress', text: 'Chargement de PHP...' });
  const [runtime, zip] = await Promise.all([loadWebRuntime('8.3'), fetch(zipUrl, { cache: 'no-cache' }).then(checked).then((r) => r.arrayBuffer())]);
  php = new PHP(runtime);
  postMessage({ type: 'progress', text: 'Préparation du site...' });
  php.writeFile('/tmp/app.zip', new Uint8Array(zip));
  const opened = await php.run({ code: `<?php
    $zip = new ZipArchive();
    if ($zip->open('/tmp/app.zip') !== true || !$zip->extractTo('/app')) { echo 'archive du site illisible'; exit; }
    $zip->close();
    unlink('/tmp/app.zip');
    require '/app/demo-boot.php';
    demoBoot(${JSON.stringify(siteUrl)});
    echo 'ok';` });
  if (opened.text !== 'ok') throw new Error(opened.text || opened.errors);

  // Le site est servi sous son vrai chemin (ex. /NovaCreneaux-demo/site) : Laravel en deduit toutes ses adresses
  const { origin, pathname: prefix } = new URL(siteUrl);
  php.mkdir('/www' + prefix.slice(0, prefix.lastIndexOf('/')));
  php.symlink('/app/public', '/www' + prefix);
  handler = new PHPRequestHandler({
    php, documentRoot: '/www', absoluteUrl: origin, cookieStore: cookies,
    getFileNotFoundAction: () => ({ type: 'internal-redirect', uri: prefix + '/index.php' }),
  });
}

function checked(response) {
  if (!response.ok) throw new Error(`archive du site introuvable (${response.status})`);
  return response;
}

async function request({ url, method, headers, body }) {
  // La demo n'a pas de tache planifiee : sans ce passage, le tableau de bord la dirait arretee
  php.writeFile(HEARTBEAT, '');
  const response = await handler.request({ url, method, headers, body: body.byteLength ? new Uint8Array(body) : undefined });
  return { status: response.httpStatusCode, headers: response.headers, body: response.bytes.slice().buffer };
}

const actions = {
  boot,
  request: ({ request: r }) => request(r),
  signOut: () => cookies.clear(),
};

addEventListener('message', ({ data }) => {
  queue = queue.then(() => actions[data.type](data)).then(
    (result) => postMessage({ id: data.id, result }, result?.body ? [result.body] : []),
    (error) => postMessage({ id: data.id, error: String(error?.message ?? error) }),
  );
});
