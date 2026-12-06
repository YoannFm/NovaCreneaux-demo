// Construction de la page de la demo. DEMO_BASE : chemin de publication (GitHub Pages : /<nom du depot>/).
const PHP_VERSION = '8-3';

/**
 * @php-wasm/web sait charger toutes les versions de PHP et l'extension intl : Vite copierait tous ces fichiers
 * (pres de 400 Mo). La demo n'utilise que PHP 8.3 sans intl ; le reste est remplace par un module vide.
 */
function onlyNeededPhp() {
  const unused = (id) => /@php-wasm\/web-\d-\d$/.test(id) && !id.endsWith(PHP_VERSION)
    || /icu\.dat$|intl\.so(\?url)?$/.test(id);
  return {
    name: 'only-needed-php',
    enforce: 'pre',
    resolveId: (id) => (unused(id) ? '\0unused:' + id : null),
    load: (id) => (id.startsWith('\0unused:') ? 'export default ""; export const getPHPLoaderModule = () => { throw new Error("PHP absent de la demo"); }; export const getIntlExtensionPath = getPHPLoaderModule;' : null),
  };
}

export default {
  base: process.env.DEMO_BASE || '/NovaCreneaux-demo/',
  plugins: [onlyNeededPhp()],
  assetsInclude: ['**/*.wasm'],
  build: { target: 'es2022', chunkSizeWarningLimit: 100000 },
  worker: { format: 'es', plugins: () => [onlyNeededPhp()] },
};
