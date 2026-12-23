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

const isAdminPath = (pathname) => pathname === '/admin' || pathname.startsWith('/admin/');

function toAdminHtml(html) {
  const adminHtml = html
    .replace('content="HairDoctor"', 'content="Panou Frizer"')
    .replace('href="/pwa/client-180.png"', 'href="/pwa/admin-180.png"')
    .replace('href="/manifest.webmanifest"', 'href="/admin.webmanifest"')
    .replace(
      'content="Alege serviciul, data și ora și programează-te online la The HairDoctor."',
      'content="Agenda frizerului și administrarea programărilor."',
    )
    .replace(
      '<title>The HairDoctor — Programări online</title>',
      '<title>The HairDoctor — Panou Frizer</title>',
    );
  if (!adminHtml.includes('href="/admin.webmanifest"')) {
    throw new Error('Could not generate admin/index.html with /admin.webmanifest');
  }
  return adminHtml;
}

export default function appIcons() {
  return {
    name: 'hairdoctor-app-icons',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const pathname = ctx.originalUrl?.split('?')[0] || '';
        return isAdminPath(pathname) ? toAdminHtml(html) : html;
      },
    },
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
    async generateBundle(_, bundle) {
      await Promise.all([...icons].map(async ([fileName, generate]) => {
        this.emitFile({ type: 'asset', fileName, source: await generate() });
      }));
      const indexAsset = bundle['index.html'];
      if (indexAsset?.type === 'asset') {
        const html = typeof indexAsset.source === 'string'
          ? indexAsset.source
          : Buffer.from(indexAsset.source).toString('utf8');
        this.emitFile({
          type: 'asset',
          fileName: 'admin/index.html',
          source: toAdminHtml(html),
        });
      }
    },
  };
}
