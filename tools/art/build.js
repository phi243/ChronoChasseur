/**
 * Dessine les images de l'app à partir des sources vectorielles de ce dossier
 * (decors.js, pictos.js, icones.js) et les range dans assets/.
 *
 *   npm i @resvg/resvg-js   (dans un dossier temporaire, hors du projet)
 *   node tools/art/build.js <dossier de node_modules> <ffmpeg>
 *
 * À relancer seulement si un dessin change.
 */
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const [, , NM, FF = 'ffmpeg'] = process.argv;
const { Resvg } = require(path.join(NM, '@resvg/resvg-js'));
const ROOT = path.join(__dirname, '../..'), ART = path.join(ROOT, 'assets/art');
const ctx = {}; vm.createContext(ctx);
const src = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
vm.runInContext(src('decors.js') + src('pictos.js') + src('icones.js')
  + ';this.EP=EP;this.DEC=DEC;this.EMB=EMB;this.sceau=sceau;this.PIC=PIC;this.I=[I1,I2,I3];', ctx);
const { EP, DEC, EMB, sceau, PIC, I } = ctx;
const NS = 'xmlns="http://www.w3.org/2000/svg"';
const png = (svg, width, out) => fs.writeFileSync(out, new Resvg(svg, {
  fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: false, fontFiles: [path.join(ROOT, 'assets/fonts/CourierPrime-Bold.ttf')] },
}).render().asPng());
const webp = (svg, width, name) => {
  const tmp = path.join(ART, name + '.png'); png(svg, width, tmp);
  execFileSync(FF, ['-v', 'error', '-y', '-i', tmp, '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', path.join(ART, name + '.webp')]);
  fs.unlinkSync(tmp);
};
fs.mkdirSync(ART, { recursive: true });

// Décors : 600 × 240 unités (le dessin déborde de chaque côté), ciel transparent.
for (const e of EP) {
  const svg = `<svg ${NS} viewBox="-100 0 600 240">${DEC[e.k]()}</svg>`;
  webp(svg, 1800, `decor-${e.k}`);
  webp(svg, 800, `decor-${e.k}-mini`);
}
// Sceaux gagnés, et leur empreinte vide (blanche : teintée par l'app).
for (const e of EP) {
  webp(sceau(e.k, 60, true).replace('<svg', `<svg ${NS}`), 240, `sceau-${e.k}`);
  webp(sceau(e.k, 60, false).replace('<svg', `<svg ${NS}`).replace(/currentColor/g, '#fff'), 200, `sceau-vide-${e.k}`);
}
for (const k of Object.keys(PIC)) webp(`<svg ${NS} viewBox="0 0 96 72">${PIC[k]}</svg>`, 384, `jeu-${k}`);

// Icônes : image entière (1024) et premier plan « adaptatif » d'Android (le centre est visible).
const FOND = ['#8accdf', '#ee7a57', '#16130f'];
['montgolfiere', 'fiche', 'sceau'].forEach((nom, i) => {
  png(`<svg ${NS} viewBox="0 0 120 120">${I[i]}</svg>`, 1024, path.join(ROOT, `assets/icons/${nom}.png`));
  // Le masque d'Android ne garde que les 72 points du milieu sur 108 : le dessin est réduit d'autant.
  const s = 0.68, d = (120 - 120 * s) / 2;
  const ballon = (k) => `<path d="M0 0h120v120H0z" fill="#8accdf"/><g transform="translate(${60 - 215 * k} ${60 - 94 * k}) scale(${k})">${DEC.lum()}</g>`;
  if (i === 0) png(`<svg ${NS} viewBox="0 0 120 120">${ballon(0.66)}</svg>`, 1024, path.join(ROOT, 'assets/icons/montgolfiere.png'));
  const plein = i === 0 ? ballon(0.46)
    : i === 1 ? `<path d="M0 0h120v120H0z" fill="#ee7a57"/><path d="M0 ${d + 84 * s}h120v60H0z" fill="#9c3519"/><g transform="translate(${d} ${d}) scale(${s})">${I[1].replace(/<path d="M0 0h120v120H0z"[^>]*>/, '').replace(/<path d="M0 84h120v36H0z"[^>]*>/, '')}</g>`
      : `<path d="M0 0h120v120H0z" fill="#16130f"/><g transform="translate(${d} ${d}) scale(${s})">${I[2].replace(/<path d="M0 0h120v120H0z"[^>]*>/, '')}</g>`;
  png(`<svg ${NS} viewBox="0 0 120 120">${plein}</svg>`, 432, path.join(ROOT, `assets/icons/${nom}-avant.png`));
  if (i === 0) { png(`<svg ${NS} viewBox="0 0 120 120">${ballon(0.66)}</svg>`, 1024, path.join(ROOT, 'assets/icon.png')); png(`<svg ${NS} viewBox="0 0 120 120">${plein}</svg>`, 1024, path.join(ROOT, 'assets/adaptive-icon.png')); png(`<svg ${NS} viewBox="0 0 120 120">${ballon(0.66)}</svg>`, 96, path.join(ROOT, 'assets/favicon.png')); }
});
// Image de démarrage : la montgolfière seule, sur fond encre.
png(`<svg ${NS} viewBox="148 8 134 170"><g>${DEC.lum().match(/<path d="M155 70a60[\s\S]*?<path d="M217 146h8l-4-4z" fill="#2b2118"\/>/)[0]}</g></svg>`, 560, path.join(ROOT, 'assets/splash-icon.png'));
// Vignettes des icônes, pour l'écran de réglages.
for (const n of ['montgolfiere', 'fiche', 'sceau', 'sablier']) {
  execFileSync(FF, ['-v', 'error', '-y', '-i', path.join(ROOT, `assets/icons/${n}.png`), '-vf', 'scale=248:248:flags=lanczos', '-c:v', 'libwebp', '-quality', '92', path.join(ART, `icone-${n}.webp`)]);
}
void EMB; console.log('ok', FOND.join(' '));
