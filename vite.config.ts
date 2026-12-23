import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Writes the list of built files into sw.js, so the whole game is stored on first visit. */
function offline(): Plugin {
  let dir = 'dist';
  return {
    name: 'offline', apply: 'build',
    configResolved(c) { dir = c.build.outDir; },
    closeBundle() {
      const files = (readdirSync(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir.length + 1))
        .filter((f) => !['sw.js', '_headers', 'link-preview.png'].includes(f) && !f.endsWith('.map') && !f.endsWith('.woff'));
      const h = createHash('sha256'); files.sort().forEach((f) => h.update(f).update(readFileSync(join(dir, f))));
      const sw = join(dir, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace("['__FILES__']", JSON.stringify(['./', ...files.map((f) => `./${f}`)])));
    },
  };
}
/** Folds the script and styles into index.html for the claude.ai preview. */
function onePage(): Plugin {
  let dir = '';
  return {
    name: 'one-page', apply: 'build', configResolved(c) { dir = c.build.outDir; },
    closeBundle() {
      const page = join(dir, 'index.html');
      let h = readFileSync(page, 'utf8').replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n?/g, ''), js = '';
      h = h.replace(/<link rel="stylesheet"[^>]*href="\.\/(.+?)"[^>]*>/, (_, f) => `<style>${readFileSync(join(dir, f), 'utf8')}</style>`)
        .replace(/<script type="module"[^>]*src="\.\/(.+?)"[^>]*><\/script>\n?/, (_, f) => { js = readFileSync(join(dir, f), 'utf8').replaceAll('</script', '<\\/script'); return ''; })
        .replace('</body>', () => `<script type="module">${js}</script>\n</body>`);
      writeFileSync(page, h);
    },
  };
}
/** Puts the publisher's name into privacy.html, or leaves the page out if it is not set. */
function privacy(who: string, mail: string, online: boolean): Plugin {
  let dir = '';
  return {
    name: 'privacy', apply: 'build', configResolved(c) { dir = c.build.outDir; },
    closeBundle: { order: 'pre', handler() {
      const f = join(dir, 'privacy.html'), safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
      if (who && mail) writeFileSync(f, readFileSync(f, 'utf8').replace(online ? /<!--offline-->[^]*?<!--\/offline-->/g : /<!--online-->[^]*?<!--\/online-->/g, '').replace(/<!--\/?(on|off)line-->/g, '').replaceAll('%PUBLISHER%', safe(who)).replaceAll('%EMAIL%', safe(mail)));
      else rmSync(f, { force: true });
    } },
  };
}
export default defineConfig(({ mode }) => { const env = loadEnv(mode, process.cwd(), 'VITE_'); return ({
  base: './',
  plugins: [react(), privacy(env.VITE_PUBLISHER, env.VITE_CONTACT_EMAIL, !!(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY)), mode === 'preview' ? onePage() : offline()],
  build: {
    target: 'es2022', outDir: mode === 'production' ? 'dist' : `dist-${mode}`, chunkSizeWarningLimit: 1600,
    // The claude.ai preview is one page with everything inside it.
    ...(mode === 'preview' || mode === 'e2e' ? { assetsInlineLimit: 1e8, modulePreload: false } : {}),
  },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
}) as never; });
