/**
 * Script de ofuscación para el frontend.
 * Protege el código JS contra ingeniería inversa.
 * - app.js → app.obf.js (ofuscado)
 * - config.js → config.obf.js (minificado)
 * Luego actualiza index.html para usar los archivos .obf.js
 *
 * Uso: node scripts/obfuscate.js
 */

const JavaScriptObfuscator = require('javascript-obfuscator');
const fs = require('fs');
const path = require('path');

const DIR_JS = path.join(__dirname, '..', 'public', 'js');

function obfuscateFile(srcName, dstName, label, options = {}) {
  const src = path.join(DIR_JS, srcName);
  const dst = path.join(DIR_JS, dstName);

  if (!fs.existsSync(src)) {
    console.warn(`  ⚠️  ${srcName} no encontrado, se omite.`);
    return;
  }

  console.log(`  → Procesando ${label}...`);
  let code = fs.readFileSync(src, 'utf-8');

  if (options.replaceImport) {
    for (const [from, to] of Object.entries(options.replaceImport)) {
      code = code.replace(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), to);
    }
  }

  const result = JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.5,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.3,
    debugProtection: false,
    disableConsoleOutput: false,
    identifierNamesGenerator: 'hexadecimal',
    numbersToExpressions: true,
    selfDefending: true,
    simplify: true,
    splitStrings: true,
    splitStringsChunkLength: 8,
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayEncoding: ['rc4'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 2,
    stringArrayWrappersChainedCalls: true,
    stringArrayWrappersParametersMaxCount: 4,
    target: 'browser',
    transformObjectKeys: true,
    unicodeEscapeSequence: false,
    ...options.obfuscatorOverrides,
  });

  fs.writeFileSync(dst, result.getObfuscatedCode(), 'utf-8');
  const srcSize = fs.statSync(src).size;
  const dstSize = fs.statSync(dst).size;
  console.log(`    ✓ ${label}: ${(srcSize / 1024).toFixed(1)}KB → ${(dstSize / 1024).toFixed(1)}KB`);
}

function updateIndexHtml() {
  const indexPath = path.join(__dirname, '..', 'public', 'index.html');
  let html = fs.readFileSync(indexPath, 'utf-8');

  const hasObf = html.includes('app.obf.js');

  if (hasObf) {
    console.log('  → index.html ya usa archivos .obf.js (sin cambios)');
  } else {
    html = html.replace('src="js/app.js"', 'src="js/app.obf.js"');
    fs.writeFileSync(indexPath, html, 'utf-8');
    console.log('  → index.html actualizado para usar app.obf.js');
  }
}

console.log('\n═══════════════════════════════════════');
console.log('  OFUSCACIÓN DE CÓDIGO FRONTEND');
console.log('═══════════════════════════════════════\n');

obfuscateFile('app.js', 'app.obf.js', 'app.js', {
  replaceImport: { './config.js': './config.obf.js' },
});

obfuscateFile('config.js', 'config.obf.js', 'config.js');

updateIndexHtml();

console.log('\n  ✅  Build completado.');
console.log('  📁  Archivos ofuscados en public/js/*.obf.js\n');
