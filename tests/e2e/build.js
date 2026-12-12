import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'

export default async function setup() {
  const dist = await mkdtemp(join(tmpdir(), 'hairdoctor-e2e-'))
  const cleanup = () => rm(dist, { force: true, recursive: true })

  try {
    await build({
      envFile: false,
      define: { 'import.meta.env.VITE_API_URL': JSON.stringify('') },
      build: { outDir: dist },
      logLevel: 'error',
    })
    process.env.HAIRDOCTOR_E2E_DIST = dist
    return cleanup
  } catch (error) {
    await cleanup()
    throw error
  }
}
