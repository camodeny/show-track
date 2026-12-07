<img src="assets/icon.svg" width="64" height="64" alt="">

# Show Track

Paste TikTok or Instagram video links and Show Track uses Gemini to work out which show or movie each clip is from. It keeps your list sorted by genre, lets you rate what you've watched, and predicts a match % for everything else.

## Run it

No build step. Serve the folder over HTTP (service workers don't run from `file://`):

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000, click **Settings**, and paste a Gemini API key from [aistudio.google.com/apikey](https://aistudio.google.com/apikey). The key and your library are stored in the browser's `localStorage`. Nothing goes to a server except the Gemini calls themselves.

## Install as an app (PWA)

- **Android / Chrome:** open the site and choose *Install app*. Once it's installed, Show Track shows up in the share sheet, so you can share a TikTok or Instagram link straight into it.
- **iPhone:** in Safari, tap Share → *Add to Home Screen*. iOS doesn't support share targets, so copy and paste links instead.

Installing on a phone needs HTTPS. Host the folder on any static host (GitHub Pages, Netlify, Cloudflare Pages) or use a tunnel such as `npx localtunnel --port 8000`.

## How it works

- **Identify:** the app gathers what it can about a link, then asks Gemini (with URL context and Google Search) to name every show in it. Compilations and "if you liked X, watch these" posts add each show.
  - TikTok: caption and cover image from TikTok's public oEmbed.
  - Instagram: Instagram blocks browsers, so the public embed page is read through [Jina Reader](https://jina.ai/reader) (free, no key). This provides the caption and every carousel slide, and the slides go to Gemini as images.
  - **From screenshots:** for anything a link can't reach, pick screenshots and Gemini reads them.
  - Tracking parameters like `?igsh=` are stripped, so the same post isn't added twice.
- **Show info:** each show page pulls from free sources:
  - [TVMaze](https://www.tvmaze.com/api) (no key): episodes, air dates, network, cast, backdrops. This powers episode tracking, the **Up next** row and "new episode" badges.
  - Wikipedia and [Wikidata](https://www.wikidata.org) (no key): movie posters, plot, director, cast, IMDb links.
  - [TMDB](https://www.themoviedb.org/settings/api) (free key, optional): sharper art, trailers, where to stream (with logos, for your region), cast photos, age ratings and **More like this**. Accepts either the v3 API key or the v4 read access token.
  - [OMDb](https://www.omdbapi.com/apikey.aspx) (free key, optional): IMDb, Rotten Tomatoes and Metacritic scores, plus awards.
  Show info refreshes every 12 hours and whenever you reopen the app, so new episodes show up on their own.
- **Dedupe:** if a link points to a show you already have, the clip is attached to that show instead of creating a duplicate.
- **Genres and tags:** broad genres come from TMDB, with TVMaze and TMDB keywords splitting TMDB's lumped TV genres ("Sci-Fi & Fantasy") and adding Thriller and Horror. About 135 nuanced tags (sub-genres like Folk Horror and Space Opera, themes like Eat the Rich and Found Family, tone like Slow Burn and Tearjerker, settings, sources) are mapped from TMDB keywords. A few combine signals: Cozy Mystery (a crime to solve, light tone, nothing grim), Comfort Comedy, Cozy Fantasy, Prestige Drama (rated 8.2+ by 1,000+ people) and Long-Running (8+ seasons). Each show keeps its 8 most defining tags. Gemini's guesses are only used when those sources have nothing, and anything you edit by hand is kept. Tags shared by 2+ shows appear as a second filter row.
- **Match %:** star ratings teach the app which genres and tags you like (1★ = −1 … 5★ = +1, shrunk toward neutral when a genre has few ratings). Each unrated show's score blends its genre affinity with its critic score.
- **More like what you love:** sends your ratings to Gemini and asks for new picks.
- **Backup:** Settings → Export/Import moves your library between devices as JSON.
