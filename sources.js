'use strict';
// Free data sources, all callable from the browser:
//   TMDB       – (free key, optional) posters, backdrops, trailers, streaming providers, cast, recommendations
//   OMDb       – (free key, optional) IMDb / Rotten Tomatoes / Metacritic scores, age rating, awards
//   TVMaze     – TV posters, backdrops, cast, network, episodes, next air date
//   Wikipedia  – movie posters, plot summary, article link
//   Wikidata   – IMDb id, directors/creators, movie cast, runtime, trailer, review scores
// Plus a poster color sampler for theming the show page.

const norm = (t) => String(t || '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]/g, '');
const stripHTML = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

// ---------- TMDB (optional key) ----------
const REGION = ((navigator.language || 'en-US').split('-')[1] || 'US').toUpperCase();
const tmdbImg = (path, size = 'w500') => path ? `https://image.tmdb.org/t/p/${size}${path}` : '';

const TMDB_GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'Historical', 27: 'Horror', 10402: 'Musical',
  9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi', 53: 'Thriller', 10752: 'War', 37: 'Western',
  10759: 'Action', 10762: 'Kids', 10764: 'Reality', 10765: 'Sci-Fi', 10766: 'Drama', 10767: 'Talk Show', 10768: 'War',
};
const tmdbGenres = (ids) => [...new Set((ids || []).map((id) => TMDB_GENRES[id]).filter(Boolean))].slice(0, 4);

// ---------- Genres and nuanced tags ----------
// TVMaze's genre names mapped onto ours. Anything not listed is passed through as-is.
const TVMAZE_GENRE = { 'Science-Fiction': 'Sci-Fi', History: 'Historical', Children: 'Kids', Music: 'Musical' };
// TVMaze genres that are really sub-genres, so they become tags instead.
const TVMAZE_TAG = { Supernatural: 'Supernatural', Espionage: 'Spy', Legal: 'Legal', Medical: 'Medical', Food: 'Cooking' };

// Broad genres, built from TMDB's genres, then TVMaze's, then a few TMDB keywords.
// TMDB lumps TV genres together ("Sci-Fi & Fantasy", "Action & Adventure") and has no
// Thriller or Horror for TV, so the other two sources fill that in.
function buildGenres({ tmdbIds = [], tvmaze = [], keywords = [] }) {
  const kw = keywords.join(' | ').toLowerCase();
  const tvm = tvmaze.filter((g) => !TVMAZE_TAG[g]).map((g) => TVMAZE_GENRE[g] || g);
  const out = [];
  for (const id of tmdbIds) {
    if (id === 10765) {
      let sci = tvm.includes('Sci-Fi') || /sci-?fi|science fiction|outer space|alien|robot|technolog|dystopi|time travel|future/.test(kw);
      let fan = tvm.includes('Fantasy') || /fantasy|magic|dragon|wizard|witch|mytholog|fairy tale|sword and sorcery/.test(kw);
      if (!sci && !fan) sci = fan = true;
      if (sci) out.push('Sci-Fi');
      if (fan) out.push('Fantasy');
    } else if (id === 10759) {
      out.push('Action');
      if (tvm.includes('Adventure')) out.push('Adventure');
    } else if (TMDB_GENRES[id]) {
      out.push(TMDB_GENRES[id]);
    }
  }
  out.push(...tvm);
  const promote = [
    ['Thriller', /thriller/], ['Horror', /\bhorror\b/], ['Superhero', /superhero/],
    ['Sitcom', /sitcom/], ['Teen', /teen drama|teenager|high school(?! teacher)/], ['Anime', /\banime\b/],
  ];
  for (const [g, re] of promote) if (re.test(kw)) out.push(g);
  return [...new Set(out.map((g) => canonicalGenre(g)).filter(Boolean))].slice(0, 5);
}

// Nuanced tags from TMDB keywords. Each rule is tested against every keyword on its own.
// Order matters: when a show matches more than MAX_TAGS, the earlier, more defining ones win.
const TAG_RULES = [
  // Sub-genres
  ['Dystopian', /dystopi|totalitarian|surveillance state|authoritarian|fascis/],
  ['Post-Apocalyptic', /post[- ]apocalyp|apocalypse|end of the world|pandemic|outbreak/],
  ['Cyberpunk', /cyberpunk/],
  ['Steampunk', /steampunk/],
  ['Space Opera', /space opera|space adventure|intergalactic|galactic (empire|war)/],
  ['Time Travel', /time travel|time loop|time machine|time[- ]manipulation/],
  ['Isekai', /isekai|transported to another world|trapped in (a )?video game/],
  ['Mecha', /\bmecha\b|giant robot/],
  ['Dark Fantasy', /dark fantasy/],
  ['Urban Fantasy', /urban fantasy/],
  ['Epic Fantasy', /fantasy world|dragon|sword and sorcery|high fantasy|epic fantasy|medieval|elves/],
  ['Psychological Thriller', /psychological thriller/],
  ['Psychological Horror', /psychological horror/],
  ['Folk Horror', /folk horror|pagan|cult ritual/],
  ['Body Horror', /body horror|mutation|parasite/],
  ['Found Footage', /found footage/],
  ['Slasher', /slasher/],
  ['Haunted House', /haunted house|haunted mansion|haunting/],
  ['Creature Feature', /monster|creature|kaiju|werewolf/],
  ['Zombies', /zombie|undead/],
  ['Vampires', /vampire/],
  ['Demons & Exorcism', /demon|exorcis|possession|^hell$|satan/],
  ['Supernatural', /supernatural|ghost|paranormal|occult|curse|spirit|youkai|yokai/],
  ['Magic', /magic|wizard|witch|sorcer|enchant/],
  ['Mythology', /mytholog|greek god|norse|legend/],
  ['Superpowers', /super ?power|supernatural power|special ability|telekines|mutant/],
  ['Anti-Hero', /anti[- ]?hero|antihero|morally ambiguous|villain protagonist/],
  ['Shōnen', /shounen|shonen/],
  ['Slice of Life', /slice of life/],
  ['Adult Animation', /adult animation/],
  ['Mockumentary', /mockumentary/],
  ['Sketch & Stand-Up', /sketch comedy|stand[- ]?up/],
  ['Anthology', /anthology/],
  ['Limited Series', /miniseries|limited series/],

  // Crime & intrigue
  ['Heist', /heist|robbery|bank robber|con artist|con man|swindl/],
  ['Serial Killer', /serial killer/],
  ['Whodunit', /whodunit|murder mystery|locked room|suspicious death/],
  ['Detective', /detective|investigat|private eye|sleuth/],
  ['Noir', /\bnoir\b/],
  ['Police', /police|^cops?$|^fbi$/],
  ['Drug Trade', /drug (dealer|lord|cartel|trafficking|trade)|cartel|meth|cocaine|heroin|narco/],
  ['Organized Crime', /mafia|\bmob\b|gangster|organized crime|yakuza|crime family|\bgangs?\b/],
  ['Assassins', /assassin|hitman|hit man|contract killer/],
  ['Cat & Mouse', /cat and mouse|manhunt|fugitive|on the run|chase/],
  ['Missing Person', /missing person|disappearance|kidnap|abduct/],
  ['Spy', /\bspy\b|spies|espionage|secret agent|\bcia\b|mi6|undercover|kgb/],
  ['Conspiracy', /conspiracy|cover[- ]up|secret (organization|society)/],
  ['Cult', /\bcults?\b/],
  ['Prison', /prison|inmate|\bjail/],
  ['Legal', /^lawyers?$|attorney|courtroom|law firm|legal (drama|thriller)|^trial$/],
  ['Medical', /^hospital$|doctor|surgeon|medical drama|nurse|paramedic/],
  ['Political', /(?<!office )politic|president|white house|election|senat|parliament/],
  ['Palace Intrigue', /intrigue|power struggle|royal court|throne|succession|monarch|^king$|^queen$/],
  ['Journalism', /journalis|reporter|newspaper|news anchor/],
  ['Revenge', /revenge|vengeance/],
  ['Survival', /survival|stranded|plane crash|wilderness|isolation/],
  ['Disaster', /disaster|tsunami|earthquake|volcano|hurricane|sinking/],

  // Themes
  ['Mind-Bending', /alternat(e|ive) (reality|universe)|parallel (world|universe)|multiverse|simulat|dream world|subconscious|^memory$|memory loss|amnesia|high concept|surreal/],
  ['Twisty', /plot twist|twist ending|unreliable narrator|nonlinear timeline|nonlinear narrative/],
  ['AI & Robots', /artificial intelligence|^a\.?i\.?$|robot|android|cyborg|sentient|transhumanism/],
  ['Tech', /technology|hacker|hacking|cyber|virtual reality|social media|internet|silicon valley/],
  ['Gaming', /(?<!based on )video ?game|gamer|esports|virtual world/],
  ['Space', /outer space|spaceship|spacecraft|space travel|astronaut|space station|planet/],
  ['Aliens', /alien|extraterrestrial|first contact|ufo/],
  ['Near Future', /near future|futuristic/],
  ['Clones & Biotech', /clon(e|ing)|genetic|eugenic|biotech/],
  ['Afterlife', /afterlife|heaven|purgatory|life after death|reincarnat/],
  ['Double Lives', /identity (swap|theft)|double life|doppelg|impost[eo]r|secret identity|hidden identity|body swap/],
  ['Psychological', /psycholog|psychopath|sociopath|narcissis|mental (illness|disorder)|schizophren|psychiatr|manipulation|paranoia|obsession|gaslight|split personality/],
  ['Eat the Rich', /\bwealth|\brich\b|mogul|billionaire|eat the rich|privilege|upper class|class (divide|differences)|rich family/],
  ['Social Commentary', /social (commentary|issues|satire|criticism)|racism|inequality|class struggle/],
  ['Satire', /satir|parody|spoof/],
  ['Addiction', /addiction|alcoholism|alcoholic|drug addict|recovering/],
  ['Faith & Religion', /religio|christianity|priest|church|\bnun\b|faith/],
  ['Workplace', /workplace|^office$|office politics|coworker|co-worker|corporat/],
  ['Military', /military|army|soldier|navy|marines|platoon/],
  ['World War II', /world war ii|nazi|holocaust/],
  ['Ancient World', /ancient (rome|greece|egypt)|roman empire|viking|gladiator|^epic$/],
  ['Pirates', /pirate/],
  ['Quest', /quest|treasure hunt|treasure|journey to/],
  ['Road Trip', /road trip|road movie/],
  ['Underdog', /underdog|against all odds|tournament|competition|rivalry/],
  ['Martial Arts', /martial arts|kung fu|samurai|ninja|swordplay|katana/],
  ['Sports', /\bsports?\b|football|basketball|baseball|boxing|soccer|hockey|racing|olympic/],
  ['Music', /musician|singer|rock band|music industry|hip hop|rapper|k-pop/],
  ['Cooking', /\bcook|chef|restaurant|kitchen|baking/],
  ['Animals', /^animals?$|^dog$|^cat$|^horse$|wildlife|nature documentary/],
  ['Holiday', /christmas|holiday season|thanksgiving|santa claus/],

  // Relationships
  ['Slow-Burn Romance', /slow burn/],
  ['Love Triangle', /love triangle|love polygon/],
  ['Enemies to Lovers', /enemies to lovers|hate to love/],
  ['Forbidden Love', /forbidden love|star[- ]crossed|secret relationship/],
  ['First Love', /first love|teen romance|young love/],
  ['Rom-Com', /romantic comedy|rom-?com/],
  ['Found Family', /found family|chosen family|surrogate family/],
  ['Friendship', /^friendship$|best friends?|group of friends|bromance|male friendship|female friendship/],
  ['Family Drama', /family (drama|relationships|secrets|business|dynamics|feud|conflict)|dysfunctional family|siblings/],
  ['Parenthood', /parenthood|single (mother|father|parent)|pregnan|parenting|motherhood|fatherhood/],
  ['Coming of Age', /coming of age|growing up|adolescen|puberty/],
  ['High School', /high school(?! teacher)|teen drama|school life/],
  ['College', /college|university|campus/],
  ['LGBTQ+', /lgbt|\bgay\b|lesbian|queer|transgender|boys' love/],
  ['Female-Led', /female protagonist|strong female|female empowerment|feminis/],
  ['Ensemble Cast', /ensemble cast|multiple storylines/],

  // Tone
  ['Dark Comedy', /dark comedy|black comedy|dark humou?r/],
  ['Absurdist', /absurd|surrealism|slapstick|nonsense/],
  ['Witty', /witty|clever dialogue|banter/],
  ['Raunchy', /adult humou?r|raunchy|crude humou?r|stoner/],
  ['Quirky', /quirky|eccentric|offbeat/],
  ['Edge of Your Seat', /suspenseful|^tense$|^intense$|race against time|nail[- ]biting|thrilling|exhilarat/],
  ['Slow Burn', /meditative|contemplative|introspective|reflective|wistful|slow[- ]paced/],
  ['Moody', /atmospheric|moody|eerie|^somber$|melanchol|haunting/],
  ['Tearjerker', /tearjerker|terminal illness|loss of (a )?loved one|grief|^tragic$|^tragedy$|bittersweet|dying and death/],
  ['Dark & Gritty', /^dark$|gritty|^violent$|violence|brutal|^bleak$|^grim$|cruel/],
  ['Gory', /\bgore\b|gory|splatter|torture/],
  ['Cerebral', /intellectual|cerebral|philosoph|thought[- ]provoking/],
  ['Feel-Good', /feel[- ]good|heartwarming|wholesome|^uplifting$|^hopeful$|^cozy$|lighthearted|joyful|comforting|whimsical|^cheerful$|optimistic/],
  ['Inspiring', /inspirational|inspiring|true hero|overcoming adversity/],
  ['Nostalgic', /nostalgi/],
  ['Guilty Pleasure', /telenovela|soap opera|guilty pleasure|housewives|melodrama/],

  // Setting & era
  ['Period Piece', /period (drama|piece)|\d\d?th century|victorian|regency|aristocra|historical (drama|fiction)|\b1[89][0-6]0s\b/],
  ['Retro', /\b19[789]0s\b/],
  ['Small Town', /small town|rural|village/],
  ['Big City', /new york city|^london|^tokyo|^paris/],
  ['Island & Resort', /island|resort|vacation|luxury hotel/],
  ['Neo-Western', /neo-?western|modern western/],

  // Source
  ['True Story', /based on (a )?true story|true crime|biograph|based on real/],
  ['Based on a Book', /based on (novel|book|novel or book|short story|young adult novel|children's book|light novel|web novel)/],
  ['Based on a Comic', /based on (comic|manga|graphic novel|webcomic|webtoon)/],
  ['Based on a Game', /based on (a )?video ?game/],
];

// Tags that need genres, ratings or a mix of keywords, like a cozy mystery: a murder to solve, but light.
const COMBO_TAGS = ['Cozy Mystery', 'Cozy Fantasy', 'Comfort Comedy', 'Prestige Drama', 'Long-Running'];
const TAGS = [...COMBO_TAGS, ...TAG_RULES.map(([t]) => t)];
const MAX_TAGS = 8;

const LIGHT_TONE = /lighthearted|playful|joyful|comforting|whimsical|charming|cozy|cosy|calm|feel[- ]good|heartwarming|wholesome|sympathetic|understated|quirky|cheerful/;
const DARK_TONE = /serial killer|grim|depressing|dreary|bleak|gritty|violent|brutal|child murder|disturbing|gore|torture|psychopath|dark comedy|satir|social commentary/;

function comboTags({ genres, kws, rating, votes, seasons }) {
  const has = (re) => kws.some((k) => re.test(k));
  const light = has(LIGHT_TONE) || genres.includes('Comedy') || genres.includes('Sitcom');
  const dark = has(DARK_TONE);
  const out = [];
  // A crime to solve, not just a mystery-shaped plot (keeps out things like Upload).
  const mystery = has(/whodunit|murder|detective|sleuth|investigat/) || (genres.includes('Mystery') && genres.includes('Crime'));
  if (has(/cos?zy (crime|mystery)|cosy crime|amateur (sleuth|detective)/) || (mystery && light && !dark)) out.push('Cozy Mystery');
  if (genres.includes('Fantasy') && has(/cozy|cosy|whimsical|heartwarming|wholesome|fairy tale|comforting/) && !dark) out.push('Cozy Fantasy');
  if ((genres.includes('Comedy') || genres.includes('Sitcom')) && has(/feel[- ]good|heartwarming|wholesome|comforting|found family|optimis/) && !dark) out.push('Comfort Comedy');
  // Highly rated by lots of people, and a grown-up drama rather than a cartoon or reality show.
  const notPrestige = ['Animation', 'Anime', 'Kids', 'Reality', 'Family', 'Romance', 'Talk Show', 'Game Show'].some((g) => genres.includes(g)) || seasons >= 8;
  if (genres.includes('Drama') && rating >= 8.2 && votes >= 1000 && !notPrestige) out.push('Prestige Drama');
  if (seasons >= 8) out.push('Long-Running');
  return out;
}

function buildTags({ keywords = [], tvmaze = [], genres = [], rating = 0, votes = 0, seasons = 0 }) {
  const kws = keywords.map((k) => k.toLowerCase());
  const out = [
    ...comboTags({ genres, kws, rating, votes, seasons }),
    ...TAG_RULES.filter(([, re]) => kws.some((k) => re.test(k))).map(([t]) => t),
  ];
  for (const g of tvmaze) if (TVMAZE_TAG[g]) out.push(TVMAZE_TAG[g]);
  return [...new Set(out)].slice(0, MAX_TAGS);
}

const tmdb = {
  // Accepts either a v3 API key or a v4 read access token (the long "eyJ…" one).
  async get(key, path, params = {}) {
    const url = new URL('https://api.themoviedb.org/3' + path);
    for (const [k, v] of Object.entries(params)) if (v != null && v !== '') url.searchParams.set(k, v);
    const headers = {};
    if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
    else url.searchParams.set('api_key', key);
    const res = await fetch(url, { headers });
    if (res.status === 401) throw new Error('TMDB rejected the key. Check it in Settings.');
    return res.ok ? res.json() : null;
  },

  async find(key, show) {
    const kinds = show.type === 'Movie' ? ['movie', 'tv'] : ['tv', 'movie'];
    for (const kind of kinds) {
      const yearParam = kind === 'movie' ? { year: show.year } : { first_air_date_year: show.year };
      let j = await tmdb.get(key, `/search/${kind}`, { query: show.title, ...yearParam });
      if (!j?.results?.length && show.year) j = await tmdb.get(key, `/search/${kind}`, { query: show.title });
      const results = j?.results || [];
      const name = (r) => r.title || r.name || '';
      const hit = results.find((r) => norm(name(r)) === norm(show.title) || norm(r.original_title || r.original_name) === norm(show.title));
      if (hit) return { id: hit.id, kind };
      if (kind === kinds[0] && results[0] && results[0].popularity > 5) return { id: results[0].id, kind };
    }
    return null;
  },

  async details(key, kind, id) {
    const append = kind === 'tv'
      ? 'videos,watch/providers,aggregate_credits,recommendations,external_ids,content_ratings,keywords'
      : 'videos,watch/providers,credits,recommendations,release_dates,keywords';
    return tmdb.get(key, `/${kind}/${id}`, { append_to_response: append, language: 'en-US' });
  },
};

function parseTmdb(d, kind) {
  const year = (s) => Number(String(s || '').slice(0, 4)) || null;
  const vids = (d.videos?.results || []).filter((v) => v.site === 'YouTube');
  const trailer = vids.find((v) => v.type === 'Trailer' && v.official) || vids.find((v) => v.type === 'Trailer') || vids.find((v) => v.type === 'Teaser');
  const prov = d['watch/providers']?.results?.[REGION];
  // Drop add-on variants like "Netflix Standard with Ads" or "Apple TV Amazon Channel" when the main service is listed.
  const list = (arr) => {
    const sorted = (arr || []).sort((a, b) => a.display_priority - b.display_priority)
      .map((p) => ({ name: p.provider_name, logo: tmdbImg(p.logo_path, 'w92') }));
    return sorted.filter((p, i) => sorted.findIndex((x) => x.name === p.name) === i
      && !sorted.some((x) => x !== p && x.name.length < p.name.length && p.name.startsWith(x.name + ' ')));
  };
  const castRaw = kind === 'tv' ? d.aggregate_credits?.cast : d.credits?.cast;
  const cert = kind === 'tv'
    ? d.content_ratings?.results?.find((r) => r.iso_3166_1 === REGION)?.rating
    : d.release_dates?.results?.find((r) => r.iso_3166_1 === REGION)?.release_dates?.find((r) => r.certification)?.certification;
  return {
    tmdbId: d.id,
    tmdbKind: kind,
    poster: tmdbImg(d.poster_path, 'w500'),
    backdrop: tmdbImg(d.backdrop_path, 'w1280'),
    tagline: d.tagline || '',
    overview: d.overview || '',
    tmdbRating: d.vote_count > 20 ? Math.round(d.vote_average * 10) / 10 : null,
    tmdbVotes: d.vote_count || 0,
    runtime: d.runtime || d.episode_run_time?.[0] || null,
    seasons: d.number_of_seasons || null,
    episodeCount: d.number_of_episodes || null,
    imdb: d.imdb_id || d.external_ids?.imdb_id || '',
    trailer: trailer?.key || '',
    certification: cert || '',
    genreIds: (d.genres || []).map((g) => g.id),
    keywords: (d.keywords?.results || d.keywords?.keywords || []).map((k) => k.name),
    year: year(d.release_date || d.first_air_date),
    creators: (d.created_by || []).map((c) => c.name).slice(0, 3),
    directors: (d.credits?.crew || []).filter((c) => c.job === 'Director').map((c) => c.name).slice(0, 3),
    providers: prov ? {
      link: prov.link,
      stream: list([...(prov.flatrate || []), ...(prov.free || []), ...(prov.ads || [])]),
      rent: list(prov.rent),
      buy: list(prov.buy),
    } : null,
    cast: (castRaw || []).slice(0, 15).map((c) => ({
      name: c.name,
      character: c.character || c.roles?.[0]?.character || '',
      photo: tmdbImg(c.profile_path, 'w185'),
    })),
    recs: (d.recommendations?.results || []).slice(0, 12).map((r) => ({
      tmdbId: r.id,
      kind: r.media_type || kind,
      title: r.title || r.name,
      year: year(r.release_date || r.first_air_date),
      poster: tmdbImg(r.poster_path, 'w342'),
      overview: r.overview || '',
      genres: tmdbGenres(r.genre_ids),
      rating: r.vote_average ? Math.round(r.vote_average * 10) / 10 : null,
    })),
  };
}

// ---------- OMDb (optional key) ----------
async function omdbScores(key, imdb) {
  const j = await getJSON(`https://www.omdbapi.com/?i=${encodeURIComponent(imdb)}&apikey=${encodeURIComponent(key)}`);
  if (!j) return {};
  if (j.Response !== 'True') {
    if (/invalid api key/i.test(j.Error || '')) throw new Error('OMDb rejected the key. Check it in Settings.');
    return {};
  }
  const na = (v) => (v && v !== 'N/A' ? v : '');
  const out = { rated: na(j.Rated), awards: na(j.Awards), boxOffice: na(j.BoxOffice) };
  if (na(j.imdbRating)) out.imdbRating = Number(j.imdbRating);
  for (const r of j.Ratings || []) {
    if (r.Source === 'Rotten Tomatoes') out.rt = parseInt(r.Value, 10);
    if (r.Source === 'Metacritic') out.metacritic = parseInt(r.Value, 10);
  }
  return out;
}

// ---------- TVMaze ----------
const tvmaze = {
  async find(title, year) {
    const results = await getJSON('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(title)) || [];
    const yearOf = (r) => Number(String(r.show.premiered || '').slice(0, 4)) || null;
    const same = results.filter((r) => norm(r.show.name) === norm(title));
    return (same.find((r) => !year || !yearOf(r) || Math.abs(yearOf(r) - year) <= 1) || (!year && same[0]) || null)?.show || null;
  },

  async details(id) {
    return getJSON(`https://api.tvmaze.com/shows/${id}?embed[]=cast&embed[]=images&embed[]=nextepisode&embed[]=crew`);
  },

  // Compact episode rows: [id, season, number, name, airstamp ms, runtime, image path]
  async episodes(id) {
    const eps = await getJSON(`https://api.tvmaze.com/shows/${id}/episodes`) || [];
    return eps.map((e) => [
      e.id, e.season, e.number, e.name || `Episode ${e.number}`,
      e.airstamp ? Date.parse(e.airstamp) : null, e.runtime || null,
      e.image?.medium?.replace('https://static.tvmaze.com/uploads/images/', '') || '',
    ]);
  },
};
const tvmazeImage = (path) => path ? 'https://static.tvmaze.com/uploads/images/' + path : '';

// ---------- Wikipedia ----------
const MEDIA_WORDS = /film|movie|series|television|tv|anime|manga|sitcom|show|documentary|drama|comedy|miniseries|programme/i;

async function wikiSummary(show) {
  const { title, year } = show;
  const kind = show.type === 'Movie' ? 'film' : 'TV series';
  const candidates = [
    show.wikiTitle,
    year && `${title} (${year} ${kind})`,
    `${title} (${kind})`,
    show.type === 'Anime' && `${title} (anime)`,
    title,
  ].filter(Boolean);
  for (const c of [...new Set(candidates)]) {
    try {
      const j = await getJSON('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(c.replace(/ /g, '_')));
      if (!j || j.type === 'disambiguation' || !MEDIA_WORDS.test(j.description || '')) continue;
      const w = j.originalimage?.width || 0;
      const image = j.thumbnail?.source
        ? (w > 600 ? j.thumbnail.source.replace(/\/\d+px-/, '/600px-') : (j.originalimage?.source || j.thumbnail.source))
        : '';
      return { title: j.title, extract: j.extract || '', image, qid: j.wikibase_item || '', url: j.content_urls?.mobile?.page || '' };
    } catch { /* try next */ }
  }
  return null;
}

// Headshots for a list of English Wikipedia article titles.
async function wikiThumbs(titles) {
  if (!titles.length) return {};
  const j = await getJSON('https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=240&format=json&formatversion=2&origin=*&titles='
    + encodeURIComponent(titles.join('|')));
  const out = {};
  const back = {};
  for (const n of j?.query?.normalized || []) back[n.to] = n.from;
  for (const p of j?.query?.pages || []) if (p.thumbnail) out[back[p.title] || p.title] = p.thumbnail.source;
  return out;
}

// ---------- Wikidata ----------
const WD = 'https://www.wikidata.org/w/api.php?format=json&origin=*&action=wbgetentities';
const ROTTEN_TOMATOES = 'Q105584';
const METACRITIC = 'Q150248';

async function wikidataFacts(qid, wantCast) {
  const j = await getJSON(`${WD}&props=claims&ids=${qid}`);
  const c = j?.entities?.[qid]?.claims;
  if (!c) return {};
  const val = (s) => s?.datavalue?.value;
  const ids = (p, n = 6) => (c[p] || []).map((x) => val(x.mainsnak)?.id).filter(Boolean).slice(0, n);
  const facts = {
    imdb: val(c.P345?.[0]?.mainsnak) || '',
    youtube: val(c.P1651?.at(-1)?.mainsnak) || '',
  };
  const dur = val(c.P2047?.[0]?.mainsnak);
  if (dur?.amount) facts.runtime = Math.round(Number(dur.amount));

  // Review scores come as strings like "93%" or "86/100", tagged with who published them.
  for (const x of c.P444 || []) {
    const by = x.qualifiers?.P447?.[0]?.datavalue?.value?.id;
    const v = String(val(x.mainsnak) || '');
    if (by === ROTTEN_TOMATOES && /%$/.test(v)) facts.rt = parseInt(v, 10);
    if (by === METACRITIC && /\/100$/.test(v)) facts.metacritic = parseInt(v, 10);
  }

  const directorIds = ids('P57', 3);
  const creatorIds = ids('P170', 3);
  const castClaims = wantCast ? (c.P161 || []).slice(0, 12) : [];
  const castIds = castClaims.map((x) => val(x.mainsnak)?.id).filter(Boolean);
  const roleIds = castClaims.map((x) => x.qualifiers?.P453?.[0]?.datavalue?.value?.id).filter(Boolean);
  const all = [...new Set([...directorIds, ...creatorIds, ...castIds, ...roleIds])].slice(0, 50);
  if (!all.length) return facts;

  const people = await getJSON(`${WD}&props=labels|sitelinks&languages=en&sitefilter=enwiki&ids=${all.join('|')}`);
  const label = (id) => people?.entities?.[id]?.labels?.en?.value || '';
  const article = (id) => people?.entities?.[id]?.sitelinks?.enwiki?.title || '';
  facts.directors = directorIds.map(label).filter(Boolean);
  facts.creators = creatorIds.map(label).filter(Boolean);
  if (castIds.length) {
    const photos = await wikiThumbs(castIds.map(article).filter(Boolean)).catch(() => ({}));
    facts.cast = castClaims.map((x) => {
      const id = val(x.mainsnak)?.id;
      const role = x.qualifiers?.P453?.[0]?.datavalue?.value?.id;
      return { name: label(id), character: role ? label(role) : '', photo: photos[article(id)] || '' };
    }).filter((p) => p.name);
  }
  return facts;
}

// ---------- Poster color ----------
// Average hue of the poster's colorful pixels, used to tint the show page.
function posterHue(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const size = 32;
        const cv = document.createElement('canvas');
        cv.width = cv.height = size;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        const d = ctx.getImageData(0, 0, size, size).data;
        let x = 0, y = 0, total = 0;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
          const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, delta = max - min;
          if (delta < 0.08) continue;
          const s = delta / (1 - Math.abs(2 * l - 1));
          let h = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
          h = (h * 60 + 360) % 360;
          const w = s * (1 - Math.abs(l - 0.5) * 1.6);
          x += Math.cos(h * Math.PI / 180) * w;
          y += Math.sin(h * Math.PI / 180) * w;
          total += w;
        }
        if (total < 8) return resolve(null);
        resolve(Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ---------- Everything for one show ----------
// Bump when enrichShow starts returning new fields, so saved shows get refreshed.
const EXT_VERSION = 4;
// keys: { tmdb, omdb } – both optional. Higher-quality sources win when they have data.
async function enrichShow(show, keys = {}) {
  const ext = { fetchedAt: Date.now() };
  const prev = show.ext || {};
  const isMovie = show.type === 'Movie';
  const errors = [];

  if (keys.tmdb) {
    try {
      const hit = prev.tmdbId ? { id: prev.tmdbId, kind: prev.tmdbKind } : await tmdb.find(keys.tmdb, show);
      const d = hit && await tmdb.details(keys.tmdb, hit.kind, hit.id);
      if (d) Object.assign(ext, parseTmdb(d, hit.kind));
    } catch (err) {
      errors.push(err.message);
    }
  }

  if (!isMovie && ext.tmdbKind !== 'movie') {
    try {
      const id = prev.tvmazeId || (await tvmaze.find(show.title, show.year))?.id;
      const tv = id && await tvmaze.details(id);
      if (tv) {
        const e = tv._embedded || {};
        const bgs = (e.images || []).filter((i) => i.type === 'background');
        const bg = bgs.find((i) => i.main) || bgs[0];
        ext.tvmazeId = tv.id;
        ext.tvmazeGenres = tv.genres || [];
        ext.network = (tv.network || tv.webChannel)?.name || '';
        ext.status = tv.status || '';
        ext.tvmazeRating = tv.rating?.average || null;
        ext.runtime ||= tv.averageRuntime || tv.runtime || null;
        ext.premiered = tv.premiered || '';
        ext.ended = tv.ended || '';
        ext.imdb ||= tv.externals?.imdb || '';
        ext.summary = stripHTML(tv.summary);
        ext.officialSite = tv.officialSite || '';
        ext.poster ||= tv.image?.original || tv.image?.medium || '';
        ext.backdrop ||= bg?.resolutions?.original?.url || '';
        if (!ext.creators?.length) ext.creators = (e.crew || []).filter((c) => c.type === 'Creator').map((c) => c.person.name).slice(0, 3);
        if (!ext.cast?.length) {
          ext.cast = (e.cast || []).slice(0, 15).map((c) => ({
            name: c.person.name,
            character: c.character?.name || '',
            photo: c.person.image?.medium || c.character?.image?.medium || '',
          }));
        }
        ext.nextEp = e.nextepisode ? {
          season: e.nextepisode.season, number: e.nextepisode.number,
          name: e.nextepisode.name, airstamp: Date.parse(e.nextepisode.airstamp),
        } : null;
        ext.eps = await tvmaze.episodes(tv.id).catch(() => prev.eps || []);
      }
    } catch (err) {
      console.warn('TVMaze lookup failed', err);
    }
  }

  try {
    const wiki = await wikiSummary(show);
    if (wiki) {
      ext.extract = wiki.extract;
      ext.wikiUrl = wiki.url;
      ext.poster ||= wiki.image;
      // Wikidata only fills gaps, so skip it when TMDB already covered everything.
      const needs = !ext.imdb || !ext.cast?.length || !ext.trailer;
      if (wiki.qid && needs) {
        const wd = await wikidataFacts(wiki.qid, !ext.cast?.length).catch(() => ({}));
        ext.imdb ||= wd.imdb;
        ext.trailer ||= wd.youtube || '';
        ext.rt = wd.rt ?? null;
        ext.metacritic = wd.metacritic ?? null;
        ext.runtime ||= wd.runtime || null;
        if (!ext.directors?.length) ext.directors = wd.directors || [];
        if (!ext.creators?.length) ext.creators = wd.creators || [];
        if (!ext.cast?.length) ext.cast = wd.cast || [];
      }
    }
  } catch (err) {
    console.warn('Wikipedia lookup failed', err);
  }

  if (keys.omdb && ext.imdb) {
    try {
      const o = await omdbScores(keys.omdb, ext.imdb);
      Object.assign(ext, Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')));
    } catch (err) {
      errors.push(err.message);
    }
  }

  const tagInput = { tmdbIds: ext.genreIds || [], tvmaze: ext.tvmazeGenres || [], keywords: ext.keywords || [] };
  ext.genres = buildGenres(tagInput);
  ext.tags = buildTags({ ...tagInput, genres: ext.genres, rating: ext.tmdbRating, votes: ext.tmdbVotes, seasons: ext.seasons });
  ext.v = EXT_VERSION;

  ext.hue = await posterHue(ext.poster || show.poster);
  ext.errors = errors;
  return ext;
}

// Lightweight poster lookup for Gemini's suggestions.
async function findPoster(show, keys = {}) {
  try {
    if (keys.tmdb) {
      const hit = await tmdb.find(keys.tmdb, show).catch(() => null);
      if (hit) {
        const d = await tmdb.get(keys.tmdb, `/${hit.kind}/${hit.id}`);
        if (d?.poster_path) return tmdbImg(d.poster_path, 'w500');
      }
    }
    if (show.type !== 'Movie') {
      const tv = await tvmaze.find(show.title, show.year);
      if (tv?.image) return tv.image.original || tv.image.medium;
    }
    return (await wikiSummary(show))?.image || '';
  } catch {
    return '';
  }
}
