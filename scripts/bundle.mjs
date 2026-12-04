/**
 * Zero-dependency bundler for 「あと一歩」.
 * Compiles index.html + styles/main.css + all ES modules under src/
 * into a single self-contained HTML file at dist/ato-ippo.html
 * (100% offline-capable, zero external CDN/asset dependencies).
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

const MODULE_ORDER = [
  'src/game/constants.js',
  'src/render/biomes.js',
  'src/game/patterns.js',
  'src/game/physics.js',
  'src/game/state.js',
  'src/audio/sound.js',
  'src/render/renderer.js',
  'src/ui/hud.js',
  'src/main.js',
];

function stripModuleSyntax(source) {
  // Remove multi-line or single-line `import ... from '...';` statements
  let out = source.replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  // Convert `export function / const / let / class` into local declarations inside the IIFE
  out = out.replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
  return out.trim();
}

export function buildStandaloneHtml() {
  const htmlTemplate = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'styles/main.css'), 'utf8');

  const combinedJsParts = MODULE_ORDER.map((relPath) => {
    const raw = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    return `// ===== ${relPath} =====\n${stripModuleSyntax(raw)}`;
  });

  const bundledJs = `(() => {\n'use strict';\n${combinedJsParts.join('\n\n')}\n})();`;

  // Verify bundled JavaScript parses cleanly with zero syntax errors!
  new vm.Script(bundledJs, { filename: 'ato-ippo.bundle.js' });

  let singleHtml = htmlTemplate.replace(
    /<link\s+rel="stylesheet"\s+href="\.\/styles\/main\.css"\s*\/?>/,
    `<style>\n${css}\n  </style>`
  );

  singleHtml = singleHtml.replace(
    /<script\s+type="module"\s+src="\.\/src\/main\.js"><\/script>/,
    `<script>\n${bundledJs}\n  </script>`
  );

  return singleHtml;
}

const outDir = path.join(ROOT, 'dist');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'ato-ippo.html');
const html = buildStandaloneHtml();
fs.writeFileSync(outFile, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built standalone game bundle -> ${outFile} (${kb} KB)`);
