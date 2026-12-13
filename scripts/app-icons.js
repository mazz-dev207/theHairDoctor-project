import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const logo = fileURLToPath(new URL('../images/icon.webp', import.meta.url));
const themes = { client: '#ffffff', admin: '#202830' };
const icons = new Map();
for (const [role, background] of Object.entries(themes)) {
  for (const variant of [180, 192, 512, 'maskable']) {
    const size = variant === 'maskable' ? 512 : variant;
    // Keep the entire mark inside the safe circle of adaptive launcher icons.
    const padding = Math.ceil(size * (variant === 'maskable' ? 0.21 : 0.1));
    icons.set(`pwa/${role}-${variant}.png`, () => sharp(logo)
      .resize(size - 2 * padding, size - 2 * padding)
      .extend({ top: padding, bottom: padding, left: padding, right: padding, background })
      .flatten({ background })
      .png({ palette: true })
      .toBuffer());
  }
}

export default function appIcons() {
  return {
    name: 'hairdoctor-app-icons',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const generate = icons.get(req.url.slice(1).split('?')[0]);
        if (!generate) return next();
        try {
          res.setHeader('Content-Type', 'image/png');
          res.end(await generate());
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      await Promise.all([...icons].map(async ([fileName, generate]) => {
        this.emitFile({ type: 'asset', fileName, source: await generate() });
      }));
    },
  };
}
