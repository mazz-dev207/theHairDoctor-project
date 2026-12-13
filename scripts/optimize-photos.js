import { readdir, realpath, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import sharp from 'sharp';

const moduleId = 'virtual:hairdoctor-photos';
const resolvedId = '\0' + moduleId;
const photoName = /^(hero|gallery-\d+)\.webp$/;
const heroWidths = [320, 480, 640, 800, 1_024, 1_440];
const galleryWidths = [192, 256, 384, 512, 768];

async function findPhotos(directory) {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && photoName.test(entry.name))
      .map((entry) => entry.name)
      .sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function createVariants(path, filename, emitAsset) {
  const hero = filename === 'hero.webp';
  const widths = hero ? heroWidths : galleryWidths;
  const ratio = hero ? 4 / 3 : 1;
  const photo = sharp(path).autoOrient();
  const { autoOrient: oriented } = await photo.metadata();
  const cropWidth = Math.min(oriented.width, Math.floor(oriented.height * ratio));
  const maximum = Math.min(cropWidth, widths.at(-1));
  const candidates = [...widths.filter((width) => width < maximum), maximum];
  const variants = [];

  // Keep the crop's aspect ratio aligned with the two photo frames in the UI.
  for (const width of candidates) {
    const image = await photo.clone()
      .resize(width, Math.max(1, Math.round(width / ratio)), { fit: 'cover' })
      .webp({ quality: 76, effort: 5 })
      .toBuffer();
    const reference = emitAsset({
      type: 'asset', name: `${basename(filename, '.webp')}-${width}.webp`, source: image,
    });
    variants.push({ width, url: `import.meta.ROLLUP_FILE_URL_${reference}` });
  }

  const fallback = variants.find(({ width }) => width >= (hero ? 640 : 384)) ?? variants.at(-1);
  const sources = variants.map(({ url, width }) => `${url} + ${JSON.stringify(` ${width}w`)}`);
  return `{ src: ${fallback.url}, srcSet: [${sources.join(', ')}].join(', ') }`;
}

export default function optimizePhotos() {
  let config;
  let sourceDirectory;
  const optimizedSources = new Set();

  return {
    name: 'hairdoctor-photos',
    configResolved(resolved) {
      config = resolved;
      sourceDirectory = config.publicDir && join(config.publicDir, 'images');
    },
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return;
      if (!sourceDirectory) return 'export default {}';

      const filenames = await findPhotos(sourceDirectory);
      const photos = [];
      for (const filename of filenames) {
        const path = join(sourceDirectory, filename);
        this.addWatchFile(path);
        const key = JSON.stringify(filename);
        if (config.command === 'serve') {
          photos.push(`${key}: { src: ${JSON.stringify(config.base + 'images/' + filename)} }`);
          continue;
        }

        const variants = await createVariants(path, filename, (asset) => this.emitFile(asset));
        optimizedSources.add(filename);
        photos.push(`${key}: ${variants}`);
      }
      return `export default {\n${photos.join(',\n')}\n}`;
    },
    configureServer(server) {
      function refreshPhotos(path) {
        if (dirname(path) !== sourceDirectory || !photoName.test(basename(path))) return;
        const manifest = server.moduleGraph.getModuleById(resolvedId);
        if (manifest) server.moduleGraph.invalidateModule(manifest);
        server.ws.send({ type: 'full-reload' });
      }

      server.watcher.on('add', refreshPhotos);
      server.watcher.on('unlink', refreshPhotos);
    },
    async writeBundle(output) {
      if (!output.dir || !config.build.copyPublicDir || optimizedSources.size === 0) return;

      const target = resolve(config.root, output.dir, 'images');
      const [original, copied] = await Promise.all([realpath(sourceDirectory), realpath(target)]);
      if (original === copied) return;

      // Vite copies public assets wholesale. Ship the emitted variants and keep the originals in public/.
      await Promise.all([...optimizedSources].map((filename) => rm(join(target, filename), { force: true })));
    },
  };
}
