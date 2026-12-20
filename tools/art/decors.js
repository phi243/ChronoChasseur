/* Décors des sept époques : viewBox 400 × 240, sol vers y = 190, lumière à gauche.
   Chaque décor est dessiné en aplats (base, ombre, arête claire), sans dégradé. */
const EP = [
  { k: 'ant', nom: 'Antiquité', a: -3000, b: 499, ciel: '#f0b13a', sol: '#b9782a', pale: '#fbe7b8', nuit: '#5a3c12', fort: '#8a4f12' },
  { k: 'moy', nom: 'Moyen Âge', a: 500, b: 1499, ciel: '#74b58a', sol: '#23533b', pale: '#d3e8d6', nuit: '#1d4632', fort: '#1f5a3d' },
  { k: 'ren', nom: 'Renaissance', a: 1500, b: 1699, ciel: '#ee7a57', sol: '#9c3519', pale: '#fbd5c6', nuit: '#6a2512', fort: '#a5351a' },
  { k: 'lum', nom: 'Lumières', a: 1700, b: 1799, ciel: '#8accdf', sol: '#3f8257', pale: '#d6eef5', nuit: '#1f5365', fort: '#1c6680' },
  { k: 'xix', nom: 'XIXe siècle', a: 1800, b: 1899, ciel: '#b3a6d1', sol: '#4a3d70', pale: '#e5dff1', nuit: '#3a2f5c', fort: '#57448a' },
  { k: 'xxe', nom: 'XXe siècle', a: 1900, b: 1999, ciel: '#6b93f2', sol: '#1b347f', pale: '#d5e0fc', nuit: '#1b3684', fort: '#1f47b8' },
  { k: 'xxi', nom: 'XXIe siècle', a: 2000, b: 2026, ciel: '#f598ba', sol: '#8c2b55', pale: '#fcdce7', nuit: '#6d2243', fort: '#a82e62' },
];
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const solD = (c, y, e = 0) => `<path d="M-200 ${y}Q-60 ${y - 8 - e} 60 ${y}T260 ${y - 3}T600 ${y}V700H-200z" fill="${c}"/>`;
const nuage = (x, y, s = 1, o = .9) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 14a9 9 0 0 1 9-9 14 14 0 0 1 26-3 11 11 0 0 1 17 4 8 8 0 0 1 4 15H8a8 8 0 0 1-8-7z" fill="#fff" opacity="${o}"/>`;
const arbre = (x, y, r, c, o) => `<path d="M${x - 1.5} ${y}v${-r}h3v${r}z" fill="#5b3a21"/><circle cx="${x}" cy="${y - r * 1.5}" r="${r}" fill="${c}"/><path d="M${x} ${y - r * 2.5}a${r} ${r} 0 0 1 0 ${r * 2}a${r * 1.5} ${r * 1.5} 0 0 0 0 ${-r * 2}z" fill="${o}"/>`;
const cypres = (x, y, h, c = '#3c5a3b', o = '#28432b') => `<path d="M${x} ${y - h}q${h * .2} ${h * .55} ${h * .1} ${h}h${-h * .2}q${-h * .1} ${-h * .45} ${h * .1} ${-h}z" fill="${c}"/><path d="M${x} ${y - h}q${h * .2} ${h * .55} ${h * .1} ${h}h${-h * .07}q${h * .05} ${-h * .5} ${-h * .03} ${-h}z" fill="${o}"/>`;
const palmier = (x, y, h) => `<path d="M${x} ${y}q3 ${-h * .5} ${h * .12} ${-h}" stroke="#8a5523" stroke-width="3.4" fill="none"/>${[[-20, 4], [-15, -9], [0, -14], [15, -9], [21, 5], [10, 12], [-9, 12]].map(([a, b], i) => `<path d="M${x + h * .12} ${y - h}q${a * .6} ${b - 9} ${a} ${b}q${-a * .5} ${-b * .2 - 2} ${-a} ${-b}z" fill="${i % 2 ? '#3f6b34' : '#5b8a44'}"/>`).join('')}`;

const DEC = {
  ant: () => `
    <circle cx="322" cy="62" r="27" fill="#fff3cf"/>
    <path d="M-200 176Q-40 150 90 168T330 160T600 172V240H-200z" fill="#e39e34"/>
    <path d="M246 178 300 112 354 178z" fill="#f8dc98"/><path d="M300 112 354 178H316z" fill="#c07c25"/>
    <path d="M34 190 132 62 230 190z" fill="#fce6ae"/><path d="M132 62 230 190H162z" fill="#bd7722"/>
    <path d="M132 62l13 17-8 5-8-4-9 4-1-5z" fill="#fff8e4"/><path d="M132 62l13 17-8 5-3-9z" fill="#dca14a"/>
    <path d="M117 82h22M102 102h38M87 122h59M72 142h80M56 162h101M44 178h116" stroke="#d9a948" stroke-width="1.3"/>
    <path d="M150 84h-8M164 104h-21M180 124h-31M195 144h-41M210 164h-50" stroke="#a2631a" stroke-width="1.3"/>
    <path d="M190 190 238 128 286 190z" fill="#f8dc98"/><path d="M238 128 286 190H252z" fill="#c07c25"/>
    <path d="M228 142h13M217 157h27M204 172h43" stroke="#dcae55" stroke-width="1.2"/>
    ${solD('#cf8f30', 188)}
    <path d="M-200 205Q60 197 200 205T600 203V218H-200z" fill="#4f9fae"/><path d="M-200 211Q60 204 200 211T600 209v3Q330 208 200 214T-200 214z" fill="#7cc0c9"/>
    <path d="M262 204h34l-6 7h-23z" fill="#7a4216"/><path d="M279 168v36h-20q14-14 20-36z" fill="#fff6dd"/><path d="M279 168v36h6q4-18-6-36z" fill="#e0c48a"/>
    <path d="M336 190v-58l5-9 5 9v58z" fill="#f8dc98"/><path d="M341 123l5 9v58h-5z" fill="#c07c25"/><path d="M338 142h3M338 152h3M338 162h3" stroke="#a2631a" stroke-width="1.4"/>
    ${palmier(20, 196, 46)}${palmier(44, 199, 32)}${palmier(372, 198, 50)}
    ${solD('#b9782a', 219)}`,

  moy: () => `
    ${nuage(36, 34, .8, .75)}${nuage(330, 20, .9, .75)}
    <path d="M-200 160Q-60 120 60 146T250 128T600 152V240H-200z" fill="#5aa078"/>
    <path d="M-200 178Q-20 150 130 168T400 152T600 168V240H-200z" fill="#3f8460"/>
    <path d="M96 184V118h10v8h9v-8h10v8h9v-8h10v66z" fill="#f2f3e2"/><path d="M128 118h6v8h9v-8h1v66h-16z" fill="#b4c3a6"/>
    <path d="M94 118 120 78l26 40z" fill="#3d6f97"/><path d="M120 78l26 40h-22z" fill="#294f70"/>
    <path d="M144 184v-48h112v48z" fill="#e6ead4"/><path d="M144 136v-7h10v7h10v-7h10v7h10v-7h10v7h10v-7h10v7h10v-7h10v7h10v-7h12v12H144z" fill="#f2f3e2"/>
    <path d="M176 136V74h9v9h10v-9h10v9h10v-9h9v62z" fill="#f2f3e2"/><path d="M206 83h9v-9h9v62h-18z" fill="#b4c3a6"/>
    <path d="M172 74 200 30l28 44z" fill="#3d6f97"/><path d="M200 30l28 44h-23z" fill="#294f70"/>
    <path d="M200 30V12" stroke="#5b3a21" stroke-width="2"/><path d="M200 12l19 5-19 6z" fill="#d9482b"/>
    <path d="M252 184V106h10v8h9v-8h10v8h9v-8h10v78z" fill="#f2f3e2"/><path d="M284 114h6v-8h10v78h-16z" fill="#b4c3a6"/>
    <path d="M250 106 276 66l26 40z" fill="#3d6f97"/><path d="M276 66l26 40h-22z" fill="#294f70"/><path d="M276 66V52" stroke="#5b3a21" stroke-width="2"/><path d="M276 52l15 4-15 5z" fill="#f0b13a"/>
    <path d="M186 184v-22a14 14 0 0 1 28 0v22z" fill="#23402f"/><path d="M190 162h20M188 170h24M188 178h24M194 152v32M200 148v36M206 152v32" stroke="#6c7f63" stroke-width="1.2"/>
    <path d="M114 138h7v13h-7zM270 130h7v14h-7zM193 94h6v13h-6zM206 94h6v13h-6zM160 152h5v9h-5zM234 152h5v9h-5z" fill="#33523f"/>
    ${solD('#2f6b4b', 184)}
    <path d="M190 184h20q2 14-12 20t-10 14-34 22h62q14-14 8-24t-14-14-6-18z" fill="#dccb94"/>
    ${arbre(62, 190, 11, '#4c8b57', '#34693f')}${arbre(80, 194, 8, '#5b9a62', '#3d7547')}${arbre(326, 192, 12, '#4c8b57', '#34693f')}${arbre(348, 196, 9, '#5b9a62', '#3d7547')}${arbre(30, 200, 13, '#3f7a4b', '#2a5a37')}${arbre(376, 202, 14, '#3f7a4b', '#2a5a37')}
    ${solD('#23533b', 214)}
    <path d="M250 202l3-8 4 1 9-3 5 4-1 5 1 9h-2l-2-8h-9l-2 8h-2l-1-7z" fill="#5b3a21"/><path d="M258 192l1-9h5l2 9z" fill="#d9482b"/><circle cx="262" cy="180" r="3" fill="#f2d2a8"/><path d="M267 198l10-26" stroke="#3a2413" stroke-width="1.4"/><path d="M276 174l9 2-8 5z" fill="#f0b13a"/>`,

  ren: () => `
    <circle cx="66" cy="54" r="20" fill="#ffe2c2"/>
    <path d="M-200 150Q-40 112 100 138T330 120T600 146V240H-200z" fill="#d95f3d"/>
    <path d="M-200 170Q0 146 160 160T600 162V240H-200z" fill="#bf4a29"/>
    ${cypres(26, 168, 34)}${cypres(40, 170, 26)}${cypres(368, 166, 36)}${cypres(384, 168, 28)}
    <path d="M128 182v-44h148v44z" fill="#fff0e0"/><path d="M232 138h44v44h-44z" fill="#e6b596"/>
    <path d="M128 138l10-9h128l10 9z" fill="#b93b1f"/>
    <path d="M158 129v-17h84v17z" fill="#fff0e0"/><path d="M214 112h28v17h-28z" fill="#e6b596"/>
    <path d="M152 112c0-40 24-62 48-66 24 4 48 26 48 66z" fill="#c8462a"/><path d="M200 46c24 4 48 26 48 66h-27c2-34-8-58-21-66z" fill="#8f2b14"/>
    <path d="M200 46c-14 12-22 36-22 66M200 46c14 12 22 36 22 66M200 46v66M152 112c0-36 22-60 48-66M248 112c0-36-22-60-48-66" stroke="#ffe6d2" stroke-width="2.4" fill="none"/>
    <path d="M192 46V34h16v12z" fill="#fff0e0"/><path d="M200 34h8v12h-8z" fill="#e6b596"/><path d="M190 34l10-13 10 13z" fill="#c8462a"/><circle cx="200" cy="18" r="3" fill="#f0b13a"/><path d="M200 15V8M197 11h6" stroke="#f0b13a" stroke-width="1.6"/>
    <circle cx="172" cy="120" r="4.5" fill="#8f2b14"/><circle cx="200" cy="120" r="4.5" fill="#8f2b14"/><circle cx="228" cy="120" r="4.5" fill="#6f1f0d"/>
    <path d="M142 182v-22a7 7 0 0 1 14 0v22zM166 182v-22a7 7 0 0 1 14 0v22zM190 182v-28a10 10 0 0 1 20 0v28zM220 182v-22a7 7 0 0 1 14 0v22zM246 182v-22a7 7 0 0 1 14 0v22z" fill="#8f2b14"/>
    <path d="M288 182V72h28v110z" fill="#fff0e0"/><path d="M303 72h13v110h-13z" fill="#e6b596"/><path d="M284 72h36l-18-20z" fill="#c8462a"/><path d="M302 52l18 20h-15z" fill="#8f2b14"/><path d="M288 96h28M288 122h28M288 148h28" stroke="#d39a77" stroke-width="2"/><path d="M297 80h4v11h-4zM305 80h4v11h-4zM297 103h4v13h-4zM305 103h4v13h-4zM299 130h8v13h-8z" fill="#8f2b14"/>
    <path d="M72 182v-34h44v34z" fill="#f7c987"/><path d="M98 148h18v34H98z" fill="#d99d58"/><path d="M68 148l26-15 26 15z" fill="#b93b1f"/><path d="M80 158h7v9h-7zM103 158h7v9h-7z" fill="#8f4a1c"/>
    <path d="M328 182v-26h42v26z" fill="#f7c987"/><path d="M324 156l25-13 25 13z" fill="#b93b1f"/><path d="M336 164h7v9h-7zM354 164h7v9h-7z" fill="#8f4a1c"/>
    <path d="M-200 182H600v30H-200z" fill="#6fb0b6"/><path d="M-200 192Q0 188 200 192T600 190v3Q300 190 200 196T-200 196z" fill="#a2d2d3"/>
    <path d="M-20 182h440v7H-20z" fill="#f4d2b0"/><path d="M40 189h20a14 14 0 0 1 28 0h24a17 17 0 0 1 34 0h26a19 19 0 0 1 38 0h26a17 17 0 0 1 34 0h24a14 14 0 0 1 28 0h24v17h-12V196h-14v12h-14v-12h-8v12h-18v-12h-8v14h-24v-14h-8v14h-28v-14h-8v14h-24v-14h-8v12h-18v-12h-8v12H54v-10H40z" fill="#e8b98f" opacity="0"/>
    ${[70, 128, 190, 252, 312].map((x, i) => `<path d="M${x - 24} 212v-14a14 14 0 0 1 28 0v14z" fill="#3f8087"/>`).join('')}
    ${solD('#9c3519', 211)}
    ${cypres(350, 222, 46, '#36502f', '#233a20')}${cypres(22, 224, 52, '#36502f', '#233a20')}`,

  lum: () => `
    ${nuage(-4, 70, 1.1)}${nuage(316, 28, 1.25)}${nuage(262, 92, .7, .75)}${nuage(70, 104, .65, .75)}
    <g transform="translate(330 88) scale(.3)"><path d="M0 0a34 34 0 0 1 68 0c0 18-18 30-26 42H26C18 30 0 18 0 0z" fill="#f6d27a"/><path d="M34-34a34 34 0 0 1 34 34c0 18-18 30-26 42h-8z" fill="#c98f2c"/><path d="M27 48h14v10H27z" fill="#6b3d1a"/></g>
    <path d="M-200 168Q-20 148 140 162T600 156V240H-200z" fill="#7fc09a"/>
    <path d="M44 184v-34h96v34z" fill="#fdf6e2"/><path d="M112 150h28v34h-28z" fill="#dccca2"/><path d="M40 150l6-12h92l6 12z" fill="#5d7c9a"/>
    <path d="M78 150v34h28v-34z" fill="#fffaf0"/><path d="M74 150l18-13 18 13z" fill="#fdf6e2"/><path d="M92 137l18 13h-12z" fill="#dccca2"/><path d="M80 152h3v30h-3zM88 152h3v30h-3zM96 152h3v30h-3zM103 152h3v30h-3z" fill="#dccca2"/>
    ${rep(3, i => `<path d="M${50 + i * 9} 157h4v8h-4zM${50 + i * 9} 170h4v9h-4zM${113 + i * 9} 157h4v8h-4zM${113 + i * 9} 170h4v9h-4z" fill="#4e7187"/>`)}
    ${solD('#5aa56f', 182)}
    ${rep(5, i => `<path d="M${20 + i * 29} 193a7 7 0 0 1 14 0z" fill="#3c8055"/>`)}
    <path d="M155 70a60 52 0 0 1 120 0c0 30-28 46-42 66h-36c-14-20-42-36-42-66z" fill="#fff3c9"/>
    <path d="M215 18a60 52 0 0 1 60 52c0 30-28 46-42 66h-8c16-34 20-92-10-118z" fill="#2f6f8f"/>
    <path d="M179 28c-14 10-24 24-24 42 0 30 28 46 42 66h6c-20-28-34-70-24-108z" fill="#e05a38"/>
    <path d="M198 21c-12 36-4 82 12 115h10c16-34 18-82 5-117-9-2-18-1-27 2z" fill="#f0b13a"/>
    <path d="M156 78q59 22 118 0l-2 11q-57 20-114 0z" fill="#fffaf0"/><path d="M162 84q8 11 16 4t16 5 16 3 16-1 16-6 16-4 12-3" stroke="#c98f2c" stroke-width="2.2" fill="none"/>
    <circle cx="214" cy="56" r="10" fill="#fff3c9"/><circle cx="214" cy="56" r="5.5" fill="#c8462a"/>${rep(8, i => `<path d="M214 56l0-15" stroke="#fff3c9" stroke-width="2.2" transform="rotate(${i * 45} 214 56)"/>`)}
    <path d="M197 136l5 18M233 136l-5 18M209 136l2 18M221 136l-2 18" stroke="#6b3d1a" stroke-width="1.3"/>
    <path d="M200 154h30l-3 15h-24z" fill="#8a5523"/><path d="M217 154h13l-3 15h-10z" fill="#613712"/><path d="M200 158h30" stroke="#e0b066" stroke-width="1.6"/>
    <circle cx="209" cy="148" r="3.4" fill="#f2d2a8"/><path d="M205 154q4-5 8 0z" fill="#c8462a"/><path d="M205 146h8l-4-4z" fill="#2b2118"/><circle cx="221" cy="148" r="3.4" fill="#f2d2a8"/><path d="M217 154q4-5 8 0z" fill="#2f6f8f"/><path d="M217 146h8l-4-4z" fill="#2b2118"/>
    ${solD('#3f8257', 206)}
    ${arbre(318, 208, 15, '#4c9a5f', '#357347')}${arbre(346, 212, 19, '#418a54', '#2c633d')}${arbre(378, 208, 13, '#4c9a5f', '#357347')}
    ${[[60, 0], [74, 1], [86, 0], [150, 1], [162, 0], [262, 1], [276, 0]].map(([x, c]) => `<path d="M${x} 222v-9q4-5 8 0v9z" fill="${c ? '#1f4738' : '#2b2118'}"/><circle cx="${x + 4}" cy="208" r="2.8" fill="#f2d2a8"/><path d="M${x} 206h8l-4-4z" fill="#2b2118"/>`).join('')}`,

  xix: () => `
    <circle cx="330" cy="52" r="20" fill="#f7eede"/>
    <path d="M-200 160Q-20 136 160 150T600 146V240H-200z" fill="#9a8cc0"/>
    <path d="M286 152 300 84l6-38 6 38 14 68h-8l-4-18h-16l-4 18zM296 122h20l-3-13h-14z" fill="#8172ad"/><path d="M304 46v-8h4v8z" fill="#8172ad"/><path d="M290 134h32M294 108h24" stroke="#8172ad" stroke-width="3"/>
    <path d="M24 158V84h15v74zM52 158V66h15v92zM80 158V92h15v66z" fill="#a65b4e"/><path d="M32 84h7v74h-7zM60 66h7v92h-7zM88 92h7v66h-7z" fill="#73352f"/><path d="M22 84h19v6H22zM50 66h19v6H50zM78 92h19v6H78z" fill="#d9a08e"/>
    <path d="M31 82q-10-12 2-20t-2-22q18 8 10 22t2 20zM59 64q-12-12 2-22T58 18q20 10 11 26t2 20z" fill="#efe9f6" opacity=".9"/>
    <path d="M8 180v-28l24-14v14l24-14v14l24-14v14l24-14v42z" fill="#8a4742"/><path d="M8 180v-12h96v12z" fill="#5f2c2a"/>${rep(5, i => `<path d="M${14 + i * 18} 158h9v9h-9z" fill="#f5d68a"/>`)}
    ${solD('#6f60a0', 178)}
    <path d="M-200 172H600v8H-200z" fill="#cfc4e4"/><path d="M-200 180H600v34H-200z" fill="#8d7fb6"/>${rep(14, i => `<path d="M${-92 + i * 42} 216v-20a15 13 0 0 1 30 0v20z" fill="#5a4b86"/>`)}
    <g>
      <path d="M120 150h46v20h-46z" fill="#c8462a"/><path d="M120 162h46v8h-46z" fill="#8f2b14"/><path d="M126 153h8v7h-8zM139 153h8v7h-8zM152 153h8v7h-8z" fill="#ffe9b0"/><path d="M117 147h52v4h-52z" fill="#3a2c55"/>
      <path d="M172 150h46v20h-46z" fill="#c8462a"/><path d="M172 162h46v8h-46z" fill="#8f2b14"/><path d="M178 153h8v7h-8zM191 153h8v7h-8zM204 153h8v7h-8z" fill="#ffe9b0"/><path d="M169 147h52v4h-52z" fill="#3a2c55"/>
      <path d="M224 136h26v34h-26z" fill="#2f2546"/><path d="M221 132h33v5h-33z" fill="#f0b13a"/><path d="M229 141h9v10h-9z" fill="#ffe9b0"/>
      <path d="M250 146h44a8 8 0 0 1 0 22h-44z" fill="#463767"/><path d="M250 158h50q-2 10-8 10h-42z" fill="#2a2040"/><path d="M262 146h4v22h-4zM278 146h4v22h-4z" fill="#f0b13a"/>
      <path d="M284 146v-14h-4l3-7h12l3 7h-4v14z" fill="#2f2546"/><path d="M266 146a6 7 0 0 1 12 0z" fill="#f0b13a"/><circle cx="302" cy="157" r="3.4" fill="#ffe9b0"/><path d="M298 168l14 4h-16z" fill="#c8462a"/>
      ${[[131, 5], [155, 5], [183, 5], [207, 5], [234, 7.5], [258, 7.5], [276, 7.5], [294, 4.6]].map(([x, r]) => `<circle cx="${x}" cy="${174 - r}" r="${r}" fill="#1d1630"/><circle cx="${x}" cy="${174 - r}" r="${r * .42}" fill="#f0b13a"/>`).join('')}<path d="M234 167h42" stroke="#cfc4e4" stroke-width="2.4"/>
      <path d="M289 124q-8-12 6-18t22-4 26-10 30 2 26-6q10 12-8 18t-28 8-34 6-30 10z" fill="#f4f0fa"/><path d="M300 118q16-10 34-12t40-10q-14 14-34 16t-40 6z" fill="#d9d0ea"/>
    </g>
    ${solD('#4a3d70', 214)}
    <path d="M356 226v-62" stroke="#231a3c" stroke-width="3.6"/><path d="M349 164h14l-2-15h-10z" fill="#ffe9b0"/><path d="M347 149h18l-9-8zM348 164h16v3h-16z" fill="#231a3c"/><circle cx="356" cy="157" r="14" fill="#ffe9b0" opacity=".28"/>`,

  xxe: () => `
    <circle cx="316" cy="56" r="32" fill="#f6f1df"/><path d="M316 24a32 32 0 0 1 0 64 42 42 0 0 0 0-64z" fill="#d3cbae"/><circle cx="304" cy="46" r="6" fill="#ddd5ba"/><circle cx="318" cy="68" r="4.4" fill="#ddd5ba"/><circle cx="298" cy="64" r="3" fill="#ddd5ba"/>
    ${[[30, 30], [74, 18], [112, 44], [52, 66], [236, 22], [372, 92], [260, 78], [16, 96]].map(([x, y]) => `<path d="M${x} ${y - 4}l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="#fff"/>`).join('')}
    <path d="M-200 190v-40h220v-18h22v-22h20v30h18v-46h26v-12h4v12h4v46h26v22h160v-28h24v-18h22v30h24v-14h260v58z" fill="#4a72d8"/>
    <path d="M-200 196v-28H8v-14h28v-26h24v26h14v-16h30v30h180v-22h30v-24h26v30h22v-12h240v56z" fill="#31549f"/>
    ${[[42, 136], [50, 136], [42, 146], [50, 146], [80, 146], [88, 146], [96, 146], [80, 156], [96, 156], [290, 154], [298, 154], [306, 154], [320, 130], [330, 130], [320, 140], [330, 150], [14, 162], [24, 162]].map(([x, y]) => `<path d="M${x} ${y}h4v5h-4z" fill="#ffe08a"/>`).join('')}
    ${solD('#243f92', 188)}
    <path d="M148 198V66h5v132zM170 198V66h5v132z" fill="#d9482b"/><path d="M150 72l22 18-22 18 22 18-22 18 22 18-22 18 22 18" stroke="#d9482b" stroke-width="2.6" fill="none"/><path d="M170 84h22v4h-22zM170 120h20v4h-20zM170 156h20v4h-20z" fill="#f0b13a"/>
    <path d="M190 182V74c0-24 10-42 20-54 10 12 20 30 20 54v108z" fill="#fbf7ea"/><path d="M210 20c10 12 20 30 20 54v108h-14V74c0-22-2-40-6-54z" fill="#c9c2ab"/>
    <path d="M210 20c5 6 10 14 14 24h-28c4-10 9-18 14-24z" fill="#d9482b"/><path d="M210 20c5 6 10 14 14 24h-9c-1-9-3-17-5-24z" fill="#93260f"/><path d="M210 20V8" stroke="#16130f" stroke-width="2"/>
    <path d="M190 100h40v9h-40zM190 150h40v9h-40z" fill="#16130f"/><circle cx="208" cy="80" r="7.6" fill="#16130f"/><circle cx="208" cy="80" r="5" fill="#8accdf"/><path d="M203 118h6v24h-6z" fill="#d9482b"/>
    <path d="M190 146l-18 36h18zM230 146l18 36h-18z" fill="#d9482b"/><path d="M230 146l18 36h-9z" fill="#93260f"/><path d="M196 182h10l3 8h-16zM214 182h10l3 8h-16z" fill="#2b2b33"/>
    <path d="M196 190h14l-7 16zM212 190h14l-7 16z" fill="#f0b13a"/><path d="M130 206q8-14 26-10 10-12 30-6 20-8 36 2 20-10 34 2 18-4 26 12z" fill="#eef2ff"/><path d="M150 206q10-9 24-5 12-9 28-3 16-8 32 2 14-6 26 6z" fill="#cdd9fb"/>
    ${solD('#1b347f', 206)}
    <g transform="translate(60 92) rotate(-8)"><path d="M0 8h40l8-5v10l-8-1H6z" fill="#d9482b"/><path d="M6 0h26v3H6zM6 13h26v3H6z" fill="#fbf7ea"/><path d="M11 3v10M27 3v10" stroke="#16130f" stroke-width="1.3"/><path d="M0 2v12" stroke="#f0b13a" stroke-width="2"/></g>`,

  xxi: () => `
    <circle cx="72" cy="58" r="24" fill="#ffe9d6"/><path d="M36 66q36 14 72-16" stroke="#fff" stroke-width="3" fill="none"/>
    ${nuage(300, 84, .9, .7)}
    <path d="M-200 168Q-20 136 150 156T600 148V240H-200z" fill="#e0719a"/>
    ${[[40, 168, 62], [356, 164, 70], [322, 160, 46]].map(([x, y, h]) => `<path d="M${x - 1.6} ${y}l1-${h}h1.6l1 ${h}z" fill="#fff"/>${[0, 120, 240].map(a => `<path d="M${x} ${y - h}q4-${h * .2} 0-${h * .56}q-5 ${h * .3} 0 ${h * .56}z" fill="#fff" transform="rotate(${a + 18} ${x} ${y - h})"/>`).join('')}<circle cx="${x}" cy="${y - h}" r="2.8" fill="#8c2b55"/>`).join('')}
    <path d="M96 186V92l30-18v112z" fill="#ffd9e6"/><path d="M111 83l15-9v112h-15z" fill="#c95586"/><path d="M100 104h22M100 118h22M100 132h22M100 146h22M100 160h22" stroke="#e58bae" stroke-width="2"/>
    <path d="M134 186V66q22-14 34 0v120z" fill="#fff1f6"/><path d="M152 59q10 0 16 7v120h-16z" fill="#b5436f"/>${rep(8, i => `<path d="M138 ${80 + i * 13}h11" stroke="#f0a9c4" stroke-width="3"/><path d="M156 ${80 + i * 13}h9" stroke="#d66b97" stroke-width="3"/>`)}
    <path d="M176 186v-70h34v70z" fill="#ffd9e6"/><path d="M194 116h16v70h-16z" fill="#c95586"/><path d="M180 116l12-16 14 16z" fill="#7fb77e"/>${rep(4, i => `<path d="M181 ${126 + i * 14}h9v7h-9zM198 ${126 + i * 14}h8v7h-8z" fill="${i % 2 ? '#8accdf' : '#fff1f6'}"/>`)}
    <g transform="translate(232 24) rotate(14)"><path d="M28 10h24v22H28z" fill="#fff"/><path d="M42 10h10v22H42z" fill="#d7b9c6"/><path d="M0 12h24v18H0zM56 12h24v18H56z" fill="#2f5fd0"/><path d="M0 21h24M56 21h24M8 12v18M16 12v18M64 12v18M72 12v18" stroke="#a9c3ff" stroke-width="1.4"/><path d="M24 21h4M52 21h4" stroke="#fff" stroke-width="2.4"/><path d="M40 32v6" stroke="#fff" stroke-width="2.4"/><path d="M30 46a10 8 0 0 1 20 0z" fill="#fff"/><path d="M33 4q7-8 14 0M29 0q11-12 22 0" stroke="#fff" stroke-width="2" fill="none"/></g>
    ${solD('#c04b79', 184)}
    ${rep(5, i => `<path d="M${222 + i * 34} 198l8-16h24l-8 16z" fill="#27489c"/><path d="M${226 + i * 34} 190h24M${236 + i * 34} 182l-7 16" stroke="#8fb0ff" stroke-width="1.2"/><path d="M${236 + i * 34} 198v5" stroke="#5f1c39" stroke-width="2"/>`)}
    <path d="M-200 208H600v4H-200z" fill="#5f1c39"/><path d="M-60 188h196q30 0 48 20H-60z" fill="#fff"/><path d="M-60 199h246q4 4 7 9H-60z" fill="#d9482b"/><path d="M150 190q14 3 24 10h-24z" fill="#2b2b33"/>${rep(7, i => `<path d="M${-8 + i * 21} 191h13v6h-13z" fill="#2b2b33"/>`)}
    ${solD('#8c2b55', 216)}
    ${arbre(300, 222, 10, '#7fb77e', '#5a9360')}${arbre(376, 224, 14, '#7fb77e', '#5a9360')}`,
};

/* Fenêtre sur un décor. h et w : taille visible en unités du dessin ; dx décale le décor à droite ; bas : marge sous le sol. */
const decor = (k, { w = 400, h = 240, dx = 0, bas = 0, st = '' } = {}) =>
  `<svg class="dec" viewBox="${200 - w / 2 - dx} ${240 - h + bas} ${w} ${h}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style="background:${EP.find(e => e.k === k).ciel};${st}">${DEC[k]()}</svg>`;

/* Emblèmes des sept sceaux, dans un carré 24 × 24 */
const EMB = {
  ant: 'M2 20 12 4l10 16zM12 4l3.2 16', moy: 'M5 21V8H3V4h3v2h3V4h6v2h3V4h3v4h-2v13h-5v-5a2 2 0 0 0-4 0v5z',
  ren: 'M3 21v-6h18v6zM5 14a7 7.5 0 0 1 14 0zM11 6V3h2v3z', lum: 'M12 2a7 6.6 0 0 1 7 6.6c0 3.4-3 5-4.4 7.4H9.4C8 13.600 5 12 5 8.600A7 6.600 0 0 1 12 2zM9.500 18h5v3.500h-5z',
  xix: 'M3 8h8v6h6V9h-1V6h5v3h-1v9H3zM6.500 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM12.500 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  xxe: 'M12 1.500c3.500 3 4.500 7 4.500 10.500l3 5h-4l-1.500 5h-4l-1.500-5h-4l3-5c0-3.500 1-7.500 4.500-10.500z', xxi: 'M9.500 9h5v6h-5zM1.500 9.500H8v5H1.500zM16 9.500h6.500v5H16zM8 18a4 3 0 0 1 8 0zM11.500 4h1v5h-1z',
};
/* Sceau de cire : contour irrégulier, anneau, emblème */
const sceau = (k, t = 44, gagne = true) => `<svg width="${t}" height="${t}" viewBox="0 0 60 60" aria-hidden="true" class="${gagne ? '' : 'vide'}">${gagne
  ? `<path d="M30 2c6 0 8 4 13 5s9 5 10 10 5 8 4 14-5 8-7 13-7 8-12 9-8 5-14 4-8-5-13-7-7-7-8-12S0 30 2 24s5-7 7-12 6-5 10-7 6-3 11-3z" fill="#b3261e"/><path d="M30 2c6 0 8 4 13 5s9 5 10 10 5 8 4 14-5 8-7 13-7 8-12 9-8 5-14 4q24-6 27-28T30 2z" fill="#7d1410"/><circle cx="29" cy="29" r="19" fill="#c9352b" stroke="#8d1a14" stroke-width="1.6"/><path d="M14 24a16 16 0 0 1 12-11" stroke="#f08b80" stroke-width="2.200" fill="none" stroke-linecap="round"/><path transform="translate(16 16) scale(1.080)" d="${EMB[k]}" fill="#7d1410"/><path transform="translate(15.300 15.300) scale(1.080)" d="${EMB[k]}" fill="#ffd9d2"/>`
  : `<circle cx="30" cy="30" r="24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-dasharray="4 4" opacity=".55"/><path transform="translate(17 17) scale(1.080)" d="${EMB[k]}" fill="currentColor" opacity=".45"/>`}</svg>`;
