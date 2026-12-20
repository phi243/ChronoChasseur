/**
 * Extraction du pays principal d'un événement (heuristique mots-clés).
 *
 * L8 — Multilingue : chaque entrée porte maintenant une 2e liste de mots-clés
 * dans EN/ES/ZH/TR (formes normalisées ASCII pour les langues latines, idéogrammes
 * bruts pour le chinois). Cela permet de détecter le pays d'un event Wikipédia
 * en EN/ES/ZH/TR (cf. service `wikiEventsService` qui interroge maintenant
 * `{lang}.wikipedia.org`). Les keywords FR existants sont conservés à
 * l'identique pour la rétro-compatibilité avec les events L6/L7 stockés en FR.
 *
 * Détail :
 *  - L'`extractCountry` normalise le texte d'entrée (lower + NFD + strip des
 *    diacritiques) puis fait un simple `text.includes(keyword)`. Les keywords
 *    doivent donc déjà être dans cette forme normalisée (ex. 'turkiye', pas
 *    'Türkiye'). Les caractères chinois (CJK) ne sont pas affectés par NFD.
 *  - On reste sur une heuristique « 1er match gagne » → l'ordre dans
 *    `COUNTRIES` reste important : on garde les ordres existants.
 */

import { i18n } from '../i18n';

export interface CountryDef {
  key: string;
  label: string;
  i18nKey: string; // ex. 'countries.france'
  keywords: string[];
}

export const COUNTRIES: CountryDef[] = [
  // === Europe ===
  { key: 'france', label: 'France', i18nKey: 'countries.france', keywords: [
    // FR
    'france', 'francais', 'francaise', 'paris', 'versailles', 'lyon', 'marseille',
    'napoleon', 'louis xiv', 'louis xv', 'louis xvi', 'henri iv', 'francois ier',
    'capet', 'merovin', 'caroling', 'valois', 'bourbon', "jeanne d'arc",
    'gaule', 'gaulois', 'charlemagne', 'clovis',
    // EN / ES / TR / ZH
    'french', 'francia', 'frances', 'fransa', 'fransiz',
    '法国', '法兰西', '巴黎',
  ]},
  { key: 'royaume-uni', label: 'Royaume-Uni', i18nKey: 'countries.uk', keywords: [
    'royaume-uni', 'britannique', 'angleterre', 'anglais', 'anglaise',
    'londres', 'ecosse', 'pays de galles', 'irlande du nord',
    'churchill', 'thatcher', 'reine victoria', 'henry viii', 'elizabeth i',
    'tudor', 'stuart', 'plantagenet', 'cromwell', 'shakespeare',
    'united kingdom', 'british', 'england', 'english', 'london', 'scotland', 'wales',
    'reino unido', 'britanico', 'inglaterra', 'ingles', 'londres',
    'ingiltere', 'birlesik krallik', 'ingiliz',
    '英国', '英格兰', '伦敦', '苏格兰', '威尔士',
  ]},
  { key: 'allemagne', label: 'Allemagne', i18nKey: 'countries.germany', keywords: [
    'allemagne', 'allemand', 'allemande', 'berlin', 'munich', 'bavaria',
    'prusse', 'prussien', 'bismarck', 'hitler', 'reich', 'bundesrepub',
    'francfort', 'cologne', 'hambourg', 'weimar', 'kaiser',
    'germany', 'german', 'alemania', 'aleman', 'alemana',
    'almanya', 'alman', 'prussian', 'prusia', 'prusya',
    '德国', '德意志', '柏林', '普鲁士',
  ]},
  { key: 'italie', label: 'Italie', i18nKey: 'countries.italy', keywords: [
    'italie', 'italien', 'italienne', 'rome', 'florence', 'venise', 'milan',
    'naples', 'sicile', 'mussolini', 'medici', 'borgia', 'risorgimento',
    'garibaldi', 'romain', 'vatican', 'cesar', 'auguste',
    'italy', 'italian', 'italia', 'italiano', 'italyan', 'italya',
    'venice', 'sicily', 'venecia', 'sicilia', 'venedik', 'sicilya',
    '意大利', '罗马', '佛罗伦萨', '威尼斯',
  ]},
  { key: 'espagne', label: 'Espagne', i18nKey: 'countries.spain', keywords: [
    'espagne', 'espagnol', 'espagnole', 'madrid', 'barcelone', 'castille',
    'aragon', 'reconquista', 'franco', 'philippe ii', 'isabelle la cathol',
    'inquisition espagnol', 'al-andalus',
    'spain', 'spanish', 'espana', 'espanol',
    'ispanya', 'ispanyol', 'castile', 'castilla',
    '西班牙', '马德里', '巴塞罗那',
  ]},
  { key: 'portugal', label: 'Portugal', i18nKey: 'countries.portugal', keywords: [
    'portugal', 'portugais', 'portugaise', 'lisbonne', 'salazar', 'magellan',
    'vasco de gama', 'henri le navigateur',
    'portuguese', 'portugues', 'portekiz', 'lisboa', 'lisbon',
    '葡萄牙', '里斯本',
  ]},
  { key: 'pays-bas', label: 'Pays-Bas', i18nKey: 'countries.netherlands', keywords: [
    'pays-bas', 'hollande', 'hollandais', 'neerlandais', 'amsterdam', 'rotterdam',
    "guillaume d'orange", 'provinces-unies',
    'netherlands', 'dutch', 'holland', 'paises bajos', 'holandes',
    'hollanda', 'hollandali',
    '荷兰', '阿姆斯特丹',
  ]},
  { key: 'belgique', label: 'Belgique', i18nKey: 'countries.belgium', keywords: [
    'belgique', 'belge', 'bruxelles', 'flamand', 'wallon', 'leopold',
    'belgium', 'belgian', 'brussels', 'belgica',
    'belcika', 'belcikali',
    '比利时', '布鲁塞尔',
  ]},
  { key: 'russie', label: 'Russie / URSS', i18nKey: 'countries.russia', keywords: [
    'russie', 'russe', 'moscou', 'saint-petersbourg', 'leningrad', 'stalingrad',
    'tsar', 'tsarine', 'tsariste', 'soviet', 'sovietique', 'urss',
    'staline', 'lenine', 'gorbatchev', 'poutine', 'bolchev', 'ivan le terrible',
    'pierre le grand', 'catherine ii', 'romanov',
    'russia', 'russian', 'moscow', 'soviet union', 'rusia', 'ruso',
    'rusya', 'rus', 'sovyet',
    '俄罗斯', '苏联', '莫斯科', '列宁', '斯大林',
  ]},
  { key: 'autriche', label: 'Autriche', i18nKey: 'countries.austria', keywords: [
    'autriche', 'autrichien', 'vienne', 'habsbourg', 'francois-joseph',
    'sissi', 'imperatrice elisabeth', 'mozart', 'freud',
    'austria', 'austrian', 'vienna', 'habsburg',
    'avusturya', 'avusturyali', 'viyana', 'habsburg',
    '奥地利', '维也纳', '哈布斯堡',
  ]},
  { key: 'suisse', label: 'Suisse', i18nKey: 'countries.switzerland', keywords: [
    'suisse', 'helvet', 'geneve', 'zurich', 'berne', 'lausanne',
    'switzerland', 'swiss', 'suiza', 'suizo',
    'isvicre', 'isvicreli', 'cenevre',
    '瑞士', '日内瓦', '苏黎世',
  ]},
  { key: 'pologne', label: 'Pologne', i18nKey: 'countries.poland', keywords: [
    'pologne', 'polonais', 'varsovie', 'cracovie', 'solidarnosc', 'jean-paul ii',
    'walesa', 'pilsudski', 'sigismond',
    'poland', 'polish', 'warsaw', 'krakow',
    'polonia', 'polaco', 'polonya', 'polonyali', 'varsova',
    '波兰', '华沙',
  ]},
  { key: 'grece', label: 'Grèce', i18nKey: 'countries.greece', keywords: [
    'grece', 'grec', 'grecque', 'athenes', 'sparte', 'spartiate', 'crete',
    'olympie', 'jeux olympiques', 'alexandre le grand', 'pericles', 'platon',
    'socrate', 'aristote', 'hellen', 'byzantin', 'constantinople',
    'greece', 'greek', 'athens', 'sparta', 'crete', 'alexander the great',
    'plato', 'socrates', 'aristotle', 'byzantine',
    'grecia', 'griego', 'atenas', 'esparta',
    'yunanistan', 'yunan', 'atina', 'isparta',
    '希腊', '雅典', '斯巴达', '亚历山大大帝', '柏拉图', '苏格拉底', '亚里士多德',
    '拜占庭',
  ]},
  { key: 'empire-ottoman', label: 'Empire ottoman / Turquie', i18nKey: 'countries.ottoman', keywords: [
    'ottoman', 'turquie', 'turc', 'turque', 'ankara', 'istanbul',
    'soliman le magnifique', 'mehmed ii', 'ataturk', 'janissaire',
    'turkey', 'turkish', 'turquia',
    'turkiye', 'osmanli', 'osmanlı',
    '奥斯曼', '土耳其', '伊斯坦布尔',
  ]},
  { key: 'scandinavie', label: 'Scandinavie', i18nKey: 'countries.scandinavia', keywords: [
    'suede', 'suedois', 'stockholm', 'norvege', 'norvegien', 'oslo',
    'danemark', 'danois', 'copenhague', 'finlande', 'finlandais', 'helsinki',
    'islande', 'islandais', 'viking', 'normand', 'gustave vasa',
    'sweden', 'swedish', 'norway', 'norwegian', 'denmark', 'danish',
    'finland', 'finnish', 'iceland', 'icelandic', 'viking',
    'suecia', 'sueco', 'noruega', 'noruego', 'dinamarca', 'dines',
    'isvec', 'norvec', 'danimarka', 'finlandiya', 'izlanda',
    '瑞典', '挪威', '丹麦', '芬兰', '冰岛', '维京',
  ]},
  { key: 'hongrie', label: 'Hongrie', i18nKey: 'countries.hungary', keywords: [
    'hongrie', 'hongrois', 'budapest', 'magyar',
    'hungary', 'hungarian', 'hungria', 'hungaro', 'macaristan', 'macar',
    '匈牙利', '布达佩斯',
  ]},
  { key: 'tchequie', label: 'Tchéquie / Tchécoslovaquie', i18nKey: 'countries.czechia', keywords: [
    'tchecoslova', 'tcheque', 'prague', 'boheme', 'moravie', 'havel',
    'jan hus',
    'czech', 'czechoslovakia', 'bohemia', 'moravia',
    'checa', 'checoslovaquia',
    'cek', 'cek cumhuriyeti', 'cekoslovakya',
    '捷克', '波西米亚',
  ]},
  { key: 'ukraine', label: 'Ukraine', i18nKey: 'countries.ukraine', keywords: [
    'ukraine', 'ukrainien', 'kiev', 'kyiv', 'crimee', 'tchernobyl',
    'ukrainian', 'ucrania', 'ucraniano', 'ukrayna',
    '乌克兰', '基辅',
  ]},
  { key: 'roumanie', label: 'Roumanie / Balkans', i18nKey: 'countries.romania', keywords: [
    'roumanie', 'roumain', 'bucarest', 'ceausescu', 'transylvan', 'valachie',
    'serbie', 'serbe', 'belgrade', 'bosnie', 'croatie', 'sarajevo',
    'bulgarie', 'bulgare', 'sofia', 'macedoine', 'albanie', 'tirana',
    'romania', 'romanian', 'serbia', 'serbian', 'croatia', 'croatian',
    'bulgaria', 'bulgarian', 'albania', 'albanian',
    'rumania', 'rumano', 'serbia', 'serbio', 'croacia', 'croata',
    'bulgaria', 'macedonia', 'albania', 'bosnia',
    'romanya', 'sirbistan', 'hirvatistan', 'bulgaristan', 'arnavutluk',
    '罗马尼亚', '塞尔维亚', '克罗地亚', '保加利亚', '阿尔巴尼亚',
  ]},
  { key: 'irlande', label: 'Irlande', i18nKey: 'countries.ireland', keywords: [
    'irlande', 'irlandais', 'dublin', 'ira', 'ulster',
    'ireland', 'irish',
    'irlanda', 'irlandes',
    'irlandali',
    '爱尔兰', '都柏林',
  ]},

  // === Amériques ===
  { key: 'etats-unis', label: 'États-Unis', i18nKey: 'countries.usa', keywords: [
    'etats-unis', 'americain', 'americaine', 'usa', 'washington', 'new york',
    'lincoln', 'roosevelt', 'kennedy', 'obama', 'reagan', 'bush', 'trump', 'biden',
    "declaration d'independance", 'guerre de secession', 'guerre civile americaine',
    'maison blanche', 'congres americain', 'ku klux klan', 'wall street',
    'apollo', 'nasa', 'californie', 'texas', 'floride', 'chicago', 'los angeles',
    'martin luther king', 'rosa parks',
    'united states', 'american', 'u.s.', 'us army', 'us navy',
    'estados unidos', 'estadounidense', 'norteamericano',
    'amerika birlesik devletleri', 'amerikan',
    '美国', '美利坚', '华盛顿', '纽约',
  ]},
  { key: 'canada', label: 'Canada', i18nKey: 'countries.canada', keywords: [
    'canada', 'canadien', 'ottawa', 'quebec', 'montreal', 'toronto', 'vancouver',
    'canadian', 'canadiense', 'kanada', 'kanadali',
    '加拿大', '渥太华', '蒙特利尔', '多伦多', '温哥华',
  ]},
  { key: 'mexique', label: 'Mexique', i18nKey: 'countries.mexico', keywords: [
    'mexique', 'mexicain', 'aztec', 'maya', 'mexico', 'cortes', 'pancho villa',
    'zapata', 'frida kahlo', 'tenochtitlan', 'moctezuma',
    'mexican', 'aztec',
    'meksika', 'meksikali',
    '墨西哥', '阿兹特克', '玛雅',
  ]},
  { key: 'bresil', label: 'Brésil', i18nKey: 'countries.brazil', keywords: [
    'bresil', 'bresilien', 'brasilia', 'rio de janeiro', 'sao paulo', 'lula',
    'pedro ier', 'pedro ii', 'tordesillas',
    'brazil', 'brazilian',
    'brasil', 'brasileno',
    'brezilya', 'brezilyali',
    '巴西', '里约热内卢', '圣保罗',
  ]},
  { key: 'argentine', label: 'Argentine', i18nKey: 'countries.argentina', keywords: [
    'argentine', 'argentin', 'buenos aires', 'peron', 'evita', 'maradona',
    'borges', 'patagonie',
    'argentina', 'argentine',
    'arjantin', 'arjantinli',
    '阿根廷', '布宜诺斯艾利斯',
  ]},
  { key: 'perou-andes', label: 'Pérou / Andes', i18nKey: 'countries.peru', keywords: [
    'perou', 'lima', 'inca', 'cuzco', 'pizarro', 'machu picchu',
    'bolivie', 'la paz', 'sucre', 'tiwanaku',
    'equateur', 'quito',
    'peru', 'peruvian', 'inca', 'bolivia', 'ecuador',
    'peru', 'peruano',
    'peru', 'perulu', 'bolivya', 'ekvador',
    '秘鲁', '印加', '玻利维亚', '厄瓜多尔',
  ]},
  { key: 'amerique-sud', label: 'Amérique latine (autres)', i18nKey: 'countries.centralAmerica', keywords: [
    'chili', 'chilien', 'pinochet', 'allende', 'santiago',
    'colombie', 'colombien', 'bogota', 'venezuela', 'caracas', 'bolivar',
    'paraguay', 'asuncion', 'uruguay', 'montevideo',
    'panama', 'nicaragua', 'guatemala', 'salvador', 'honduras',
    'amerique latine', 'amerique centrale', 'liberateur', 'gran colombia',
    'chile', 'chilean', 'colombia', 'colombian', 'venezuelan', 'venezolano',
    'sili', 'sili', 'kolombiya', 'venezuela',
    '智利', '哥伦比亚', '委内瑞拉', '巴拉圭', '乌拉圭',
  ]},
  { key: 'caraibes', label: 'Caraïbes', i18nKey: 'countries.caribbean', keywords: [
    'cuba', 'cubain', 'la havane', 'havane', 'castro', 'che guevara',
    'haiti', 'haitien', 'port-au-prince', 'toussaint louverture',
    'jamaique', 'kingston',
    'porto rico', 'dominicain', 'saint-domingue',
    'antilles', 'caraibes',
    'cuban', 'haitian', 'jamaica', 'puerto rico', 'caribbean',
    'cubano', 'haitiano', 'jamaica', 'caribe',
    'kuba', 'haiti', 'jamaika', 'porto riko', 'karayipler',
    '古巴', '海地', '牙买加', '波多黎各', '加勒比',
  ]},

  // === Asie de l'Est ===
  { key: 'chine', label: 'Chine', i18nKey: 'countries.china', keywords: [
    'chine', 'chinois', 'chinoise', 'pekin', 'beijing', 'shanghai', "xi'an",
    'mao', 'tiananmen', 'han', 'tang', 'song', 'yuan', 'ming', 'qing', 'mandchou',
    'confucius', 'tibet', 'dalai-lama', 'sun yat-sen', 'tchang kai-chek',
    'longue marche', 'revolution culturelle', 'hong kong', 'taiwan',
    'grande muraille', 'cite interdite', 'deng xiaoping', 'xi jinping',
    'kublai khan',
    'china', 'chinese', 'beijing', 'shanghai', 'great wall', 'forbidden city',
    'communist china',
    'china', 'chino', 'pekin', 'gran muralla', 'ciudad prohibida',
    'cin', 'cinli', 'pekin', 'sanghay',
    '中国', '中华', '北京', '上海', '香港', '台湾', '长城', '紫禁城', '毛泽东',
    '邓小平', '习近平', '文化大革命',
  ]},
  { key: 'japon', label: 'Japon', i18nKey: 'countries.japan', keywords: [
    'japon', 'japonais', 'japonaise', 'tokyo', 'kyoto', 'osaka', 'hiroshima',
    'nagasaki', 'samourai', 'samurai', 'shogun', 'meiji', 'edo', 'kamikaze',
    'tokugawa', 'sengoku', 'heian', 'showa', 'hirohito', 'fujiwara',
    'pearl harbor', 'mont fuji', 'genji',
    'japan', 'japanese',
    'japon', 'japones',
    'japonya', 'japon', 'japonca',
    '日本', '东京', '京都', '大阪', '广岛', '长崎', '武士', '幕府',
  ]},
  { key: 'coree', label: 'Corée', i18nKey: 'countries.korea', keywords: [
    'coree', 'coreen', 'seoul', 'pyongyang', 'kim jong', 'kim il',
    'goryeo', 'joseon', 'silla', 'guerre de coree',
    'korea', 'korean', 'north korea', 'south korea',
    'corea', 'coreano',
    'kore', 'koreli', 'kuzey kore', 'guney kore',
    '韩国', '朝鲜', '首尔', '平壤', '高丽',
  ]},
  { key: 'mongolie', label: 'Mongolie / Asie centrale', i18nKey: 'countries.mongolia', keywords: [
    'mongolie', 'mongol', 'gengis khan', 'tamerlan', "horde d'or", 'oulan-bator',
    'kazakhstan', 'astana', 'ouzbekistan', 'tachkent', 'samarcande',
    'turkmenistan', 'kirghizistan', 'tadjikistan', 'route de la soie',
    'mongolia', 'mongolian', 'genghis khan', 'silk road',
    'mongolia', 'mongol', 'ruta de la seda',
    'mogol', 'mogolistan', 'cengiz han', 'ipek yolu',
    '蒙古', '成吉思汗', '丝绸之路',
  ]},

  // === Asie du Sud ===
  { key: 'inde', label: 'Inde', i18nKey: 'countries.india', keywords: [
    'inde', 'indien', 'indienne', 'new delhi', 'bombay', 'mumbai', 'calcutta',
    'gandhi', 'nehru', 'moghol', 'taj mahal', 'hindou', 'sikh',
    'bouddhisme', 'bouddha', 'akbar', 'aurangzeb', 'ashoka', 'maurya',
    'gupta', 'vijayanagara', 'compagnie des indes', 'raj britannique',
    'cachemire', 'tagore', 'subhas chandra bose', 'bangalore',
    'india', 'indian', 'mughal', 'taj mahal', 'hindu', 'buddhism', 'buddha',
    'india', 'indio',
    'hindistan', 'hint', 'budizm',
    '印度', '泰姬陵', '甘地', '佛教', '佛陀',
  ]},
  { key: 'pakistan', label: 'Pakistan', i18nKey: 'countries.pakistan', keywords: [
    'pakistan', 'pakistanais', 'islamabad', 'karachi', 'lahore', 'jinnah',
    "partition de l'inde", 'bhutto',
    'pakistani', 'partition of india',
    'pakistani',
    'pakistanli',
    '巴基斯坦', '伊斯兰堡',
  ]},
  { key: 'bangladesh', label: 'Bangladesh', i18nKey: 'countries.bangladesh', keywords: [
    'bangladesh', 'dacca', 'dhaka', 'pakistan oriental',
    'bangladeshi', 'east pakistan',
    'bangladesli',
    '孟加拉',
  ]},
  { key: 'sri-lanka', label: 'Sri Lanka', i18nKey: 'countries.sriLanka', keywords: [
    'sri lanka', 'ceylan', 'colombo', 'tigres tamouls',
    'sri lankan', 'ceylon', 'tamil tigers',
    'srilankali',
    '斯里兰卡', '锡兰',
  ]},
  { key: 'afghanistan', label: 'Afghanistan', i18nKey: 'countries.afghanistan', keywords: [
    'afghanistan', 'afghan', 'kaboul', 'taliban', 'moudjahid', 'pachtou',
    "guerre d'afghanistan",
    'kabul', 'mujahid',
    'afgan', 'afganistan',
    '阿富汗', '喀布尔', '塔利班',
  ]},

  // === Moyen-Orient ===
  { key: 'iran', label: 'Iran / Perse', i18nKey: 'countries.iran', keywords: [
    'iran', 'iranien', 'teheran', 'perse', 'persan', 'persane',
    'darius', 'xerxes', 'cyrus', 'shah', 'khomeini', 'ispahan',
    'achemenide', 'sassanide', 'safavide', 'mossadegh',
    'iranian', 'persian', 'persia', 'tehran',
    'persa', 'persia', 'teheran',
    'iranli', 'fars', 'tahran',
    '伊朗', '波斯', '德黑兰',
  ]},
  { key: 'irak', label: 'Irak / Mésopotamie', i18nKey: 'countries.iraq', keywords: [
    'irak', 'irakien', 'bagdad', 'mesopotamie', 'sumer', 'babylone', 'babylonien',
    'saddam hussein', 'hammourabi', 'assyrien', 'ninive', 'gilgamesh',
    'guerre du golfe', 'kurde', 'kurdistan',
    'iraq', 'iraqi', 'mesopotamia', 'sumerian', 'babylon', 'babylonian',
    'assyrian', 'gulf war', 'kurd', 'kurdish',
    'iraki', 'mesopotamia', 'babilonia', 'asirio', 'kurdo',
    'irakli', 'mezopotamya', 'babil', 'asur', 'kurt',
    '伊拉克', '美索不达米亚', '巴比伦', '亚述', '萨达姆', '库尔德',
  ]},
  { key: 'monde-arabe', label: 'Monde arabe / Golfe', i18nKey: 'countries.arabWorld', keywords: [
    'arabie', 'saoudite', 'la mecque', 'medine', 'mahomet', 'califat', 'omeyyade',
    'abbasside', 'fatimide',
    'syrie', 'syrien', 'damas', 'palmyre', 'al-assad',
    'liban', 'libanais', 'beyrouth', 'phenicien',
    'jordanie', 'amman',
    'palestin', 'gaza', 'cisjordan', 'olp', 'arafat',
    'yemen', 'koweit', 'oman', 'bahrein', 'qatar', 'emirats', 'dubai',
    'saudi arabia', 'mecca', 'medina', 'muhammad', 'caliphate', 'umayyad',
    'abbasid', 'syria', 'syrian', 'damascus', 'lebanon', 'lebanese', 'beirut',
    'jordan', 'palestine', 'palestinian',
    'arabia saudita', 'la meca', 'medina', 'omeya', 'abasi', 'siria',
    'libano', 'jordania', 'palestina',
    'suudi arabistan', 'mekke', 'medine', 'emevi', 'abbasi', 'suriye',
    'lubnan', 'urdun', 'filistin',
    '沙特阿拉伯', '麦加', '麦地那', '叙利亚', '黎巴嫩', '约旦', '巴勒斯坦',
  ]},
  { key: 'israel', label: 'Israël', i18nKey: 'countries.israel', keywords: [
    'israel', 'israelien', 'jerusalem', 'tel aviv', 'sionisme', 'sioniste',
    'ben gourion', 'rabin', 'netanyahu', 'shoah', 'holocauste', 'kibboutz',
    'israeli', 'zionism', 'zionist', 'holocaust',
    'israeli', 'sionismo', 'holocausto',
    'israilli', 'kudus', 'siyonizm', 'soykirim',
    '以色列', '耶路撒冷', '犹太复国主义', '大屠杀',
  ]},

  // === Asie du Sud-Est ===
  { key: 'vietnam', label: 'Vietnam', i18nKey: 'countries.vietnam', keywords: [
    'vietnam', 'vietnamien', 'hanoi', 'saigon', 'ho chi minh',
    'guerre du vietnam', 'dien bien phu', 'viet cong', 'viet minh', 'tonkin',
    'vietnamese', 'vietnam war',
    'vietnamita',
    'vietnamli',
    '越南', '河内', '西贡', '胡志明',
  ]},
  { key: 'cambodge', label: 'Cambodge / Khmer', i18nKey: 'countries.cambodia', keywords: [
    'cambodge', 'cambodgien', 'phnom penh', 'angkor', 'pol pot', 'khmer',
    'sihanouk',
    'cambodia', 'cambodian',
    'camboya', 'camboyano',
    'kambocya', 'kambocyali',
    '柬埔寨', '吴哥', '红色高棉',
  ]},
  { key: 'thailande', label: 'Thaïlande', i18nKey: 'countries.thailand', keywords: [
    'thailande', 'thai', 'bangkok', 'siam', 'siamois', 'rama',
    'thailand', 'thai', 'siamese',
    'tailandia', 'tailandes',
    'tayland', 'taylandli',
    '泰国', '曼谷', '暹罗',
  ]},
  { key: 'indonesie', label: 'Indonésie', i18nKey: 'countries.indonesia', keywords: [
    'indonesie', 'indonesien', 'jakarta', 'sukarno', 'java', 'sumatra', 'bali',
    'suharto', 'timor oriental',
    'indonesia', 'indonesian',
    'indonesia', 'indonesio',
    'endonezya', 'endonezyali',
    '印度尼西亚', '印尼', '雅加达',
  ]},
  { key: 'philippines', label: 'Philippines', i18nKey: 'countries.philippines', keywords: [
    'philippines', 'manille', 'marcos', 'aguinaldo',
    'philippine', 'filipino', 'manila',
    'filipinas', 'filipino',
    'filipinler', 'filipinli',
    '菲律宾', '马尼拉',
  ]},
  { key: 'malaisie-singapour', label: 'Malaisie / Singapour', i18nKey: 'countries.malaysia', keywords: [
    'malaisie', 'kuala lumpur', 'singapour', 'lee kuan yew',
    'malaysia', 'malaysian', 'singapore',
    'malasia', 'malayo', 'singapur',
    'malezya', 'singapur',
    '马来西亚', '吉隆坡', '新加坡',
  ]},
  { key: 'birmanie', label: 'Birmanie / Myanmar', i18nKey: 'countries.burma', keywords: [
    'birmanie', 'myanmar', 'rangoun', 'aung san', 'rohingya',
    'burma', 'burmese',
    'birmania',
    'burma', 'myanmar',
    '缅甸', '罗兴亚',
  ]},
  { key: 'laos', label: 'Laos', i18nKey: 'countries.laos', keywords: [
    'laos', 'vientiane', 'pathet lao',
    'laotian',
    'laosiano',
    'laos',
    '老挝',
  ]},

  // === Afrique du Nord ===
  { key: 'egypte', label: 'Égypte', i18nKey: 'countries.egypt', keywords: [
    'egypte', 'egyptien', 'le caire', 'pharaon', 'pyramide', 'cleopatre',
    'ramses', 'tutankhamon', 'nasser', 'alexandrie', 'sadate', 'moubarak',
    'sphinx', 'thebes', 'memphis', 'canal de suez', "fatimide d'egypte",
    'egypt', 'egyptian', 'cairo', 'pharaoh', 'pyramid', 'cleopatra',
    'tutankhamun', 'suez canal',
    'egipto', 'egipcio', 'el cairo', 'faraon', 'piramide', 'cleopatra',
    'misir', 'kahire', 'firavun', 'piramit', 'kleopatra', 'suveys',
    '埃及', '开罗', '法老', '金字塔', '克利奥帕特拉', '苏伊士',
  ]},
  { key: 'maghreb', label: 'Maghreb', i18nKey: 'countries.maghreb', keywords: [
    'algerie', 'algerien', 'alger', 'fln', 'oran',
    'maroc', 'marocain', 'rabat', 'casablanca', 'mohamed v', 'mohamed vi',
    'tunisie', 'tunisien', 'tunis', 'carthage', 'carthaginois', 'hannibal',
    'libye', 'tripoli', 'kadhafi', 'mauritanie', 'nouakchott',
    'almohades', 'almoravides', 'sahara occidental',
    'algeria', 'algerian', 'morocco', 'moroccan', 'tunisia', 'tunisian',
    'libya', 'libyan', 'gaddafi',
    'argelia', 'marruecos', 'tunez', 'libia',
    'cezayir', 'fas', 'tunus', 'libya', 'magrib',
    '阿尔及利亚', '摩洛哥', '突尼斯', '利比亚', '迦太基', '汉尼拔',
  ]},

  // === Afrique subsaharienne ===
  { key: 'afrique-australe', label: 'Afrique australe', i18nKey: 'countries.southAfrica', keywords: [
    'afrique du sud', 'sud-africain', 'apartheid', 'mandela', 'le cap', 'pretoria',
    'johannesburg', 'desmond tutu', 'soweto', 'zoulou', 'shaka',
    'zimbabwe', 'harare', 'mugabe',
    'zambie', 'lusaka',
    'mozambique', 'maputo',
    'angola', 'luanda', 'unita',
    'namibie', 'botswana', 'lesotho', 'eswatini', 'swaziland',
    'south africa', 'south african', 'apartheid', 'cape town',
    'sudafrica', 'sudafricano', 'apartheid', 'ciudad del cabo',
    'guney afrika', 'apartheid', 'cape town',
    '南非', '种族隔离', '曼德拉', '津巴布韦', '安哥拉', '莫桑比克',
  ]},
  { key: 'afrique-est', label: "Afrique de l'Est", i18nKey: 'countries.eastAfrica', keywords: [
    'kenya', 'nairobi', 'kenyatta',
    'ethiopie', 'addis-abeba', 'haile selassie', 'menelik', 'abyssinie',
    'tanzanie', 'dar es salaam', 'zanzibar', 'nyerere',
    'ouganda', 'kampala', 'idi amin',
    'rwanda', 'kigali', 'genocide rwandais', 'tutsi', 'hutu',
    'burundi', 'erythree', 'djibouti',
    'soudan', 'khartoum', 'darfour', 'soudan du sud',
    'somalie', 'mogadiscio',
    'kenyan', 'ethiopia', 'ethiopian', 'tanzania', 'tanzanian', 'uganda',
    'rwanda', 'rwandan', 'sudan', 'sudanese', 'somalia', 'somali',
    'etiopia', 'tanzania', 'sudan', 'somalia',
    'etiyopya', 'sudan', 'somali',
    '肯尼亚', '埃塞俄比亚', '坦桑尼亚', '乌干达', '卢旺达', '苏丹', '索马里',
  ]},
  { key: 'afrique-ouest', label: "Afrique de l'Ouest", i18nKey: 'countries.westAfrica', keywords: [
    'nigeria', 'lagos', 'biafra', 'abuja', 'boko haram',
    'senegal', 'dakar', 'leopold sedar senghor',
    'mali', 'tombouctou', 'bamako', 'empire du mali', 'mansa moussa', 'sundjata',
    'ghana', 'accra', 'kwame nkrumah', 'empire ashanti',
    "cote d'ivoire", 'abidjan', 'yamoussoukro', 'houphouet-boigny',
    'burkina', 'ouagadougou', 'sankara',
    'guinee', 'conakry', 'sekou toure',
    'benin', 'porto-novo', 'cotonou', 'dahomey',
    'togo', 'lome',
    'liberia', 'monrovia',
    'sierra leone', 'freetown',
    'gambie', 'niger', 'niamey', 'tchad', "n'djamena",
    'cap-vert', 'sahel',
    'empire songhai', 'royaume du benin',
    'nigerian', 'senegalese', 'malian', 'ghanaian', 'ivorian', 'liberian',
    'nigeria', 'senegal', 'mali', 'ghana', 'costa de marfil',
    'fildisi sahili', 'senegal',
    '尼日利亚', '塞内加尔', '马里', '加纳', '科特迪瓦', '利比里亚',
  ]},
  { key: 'afrique-centrale', label: 'Afrique centrale', i18nKey: 'countries.centralAfrica', keywords: [
    'congo', 'kinshasa', 'lumumba', 'mobutu', 'kabila', 'brazzaville',
    'rdc', 'zaire', 'cameroun', 'yaounde', 'douala',
    'gabon', 'libreville',
    'centrafric', 'bangui', 'bokassa',
    'guinee equatoriale', 'sao tome',
    'cameroon', 'central african republic',
    'congo', 'camerun',
    'kongo', 'kamerun',
    '刚果', '喀麦隆', '加蓬',
  ]},
  { key: 'madagascar', label: 'Madagascar', i18nKey: 'countries.madagascar', keywords: [
    'madagascar', 'malgache', 'antananarivo', 'merina',
    'malagasy',
    'madagaskar',
    '马达加斯加',
  ]},

  // === Océanie ===
  { key: 'australie', label: 'Australie', i18nKey: 'countries.australia', keywords: [
    'australie', 'australien', 'sydney', 'melbourne', 'canberra', 'brisbane',
    'aborigene', 'james cook', 'gallipoli',
    'australia', 'australian', 'aboriginal',
    'australia', 'australiano',
    'avustralya', 'avustralyali', 'aborjin',
    '澳大利亚', '悉尼', '墨尔本',
  ]},
  { key: 'nouvelle-zelande', label: 'Nouvelle-Zélande', i18nKey: 'countries.newZealand', keywords: [
    'nouvelle-zelande', 'maori', 'wellington', 'auckland', 'aotearoa',
    'new zealand', 'maori',
    'nueva zelanda',
    'yeni zelanda',
    '新西兰', '毛利',
  ]},
  { key: 'pacifique', label: 'Pacifique / Polynésie', i18nKey: 'countries.pacific', keywords: [
    'polynesie', 'tahiti', 'hawaii', 'hawaiian', 'pearl harbor',
    'fidji', 'samoa', 'tonga', 'iles marshall', 'micronesie',
    'ile de paques', 'rapanui',
    'polynesia', 'polynesian', 'fiji', 'easter island',
    'polinesia', 'fiyi', 'isla de pascua',
    'polinezya', 'fiji', 'paskalya adasi',
    '波利尼西亚', '塔希提', '夏威夷', '斐济', '复活节岛',
  ]},

  // === Antiquité (englobants — placés à la fin) ===
  { key: 'empire-romain', label: 'Empire romain', i18nKey: 'countries.romanEmpire', keywords: [
    'empire romain', 'empereur romain', 'romain antique',
    'auguste', 'tiberius', 'caligula', 'claude', 'neron', 'trajan', 'hadrien',
    'constantin', 'theodose', 'diocletien', 'marc aurele',
    'roman empire', 'roman emperor', 'augustus', 'tiberius', 'nero', 'trajan',
    'hadrian', 'constantine', 'marcus aurelius',
    'imperio romano', 'emperador romano',
    'roma imparatorlugu', 'roma imparatoru',
    '罗马帝国', '罗马皇帝', '奥古斯都', '尼禄', '君士坦丁',
  ]},
];

/**
 * Détecte le pays le plus probable d'un texte. Retourne `null` si rien.
 */
export function extractCountry(text: string | null | undefined): string | null {
  if (!text) return null;
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’ʼ]/g, "'");

  for (const c of COUNTRIES) {
    for (const k of c.keywords) {
      if (t.includes(k)) return c.key;
    }
  }
  return null;
}

/** Helper FR (legacy, pour code non-i18n). */
export function getCountryLabel(key: string): string {
  return COUNTRIES.find(c => c.key === key)?.label ?? key;
}

/**
 * Helper i18n (L7) : retourne le label traduit du pays selon la langue active.
 * Fallback : label FR si la traduction est manquante ou la clé inconnue.
 */
export function getCountryLabelTranslated(key: string): string {
  const def = COUNTRIES.find(c => c.key === key);
  if (!def) return key;
  const translated = i18n.t(def.i18nKey);
  // i18n-js renvoie `[missing "..." translation]` quand la clé est absente.
  if (typeof translated === 'string' && !translated.startsWith('[missing')) {
    return translated;
  }
  return def.label;
}

/**
 * Liste tous les pays disponibles, triés alphabétiquement selon la langue
 * active. Utilisé par le `CountryPickerModal` (mode « Pays ciblé »).
 */
export function getAllCountriesSorted(): { key: string; label: string }[] {
  return COUNTRIES
    .map((c) => ({ key: c.key, label: getCountryLabelTranslated(c.key) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
