# Vibe Playlist

Name a song, get a playlist with the same vibe. A static page (`public/`) plus one serverless function (`api/playlist.js`) that asks free AI services for the songs. Visitors need no account, and you pay nothing.

The server tries **Gemini, then Groq, then Cloudflare Workers AI**. If one is out of free quota for the day, it moves to the next. If all three are used up, visitors see "come back tomorrow". Add one key to start; each extra key means more free playlists per day.


## Run locally

```
npm i -g vercel
cp .env.example .env     # paste your keys into .env
vercel dev
```

## Things to know

- **Free limits change without notice.** Each provider can shrink or remove its free tier. If a model is renamed or retired, set `GEMINI_MODEL`, `GROQ_MODEL` or `CLOUDFLARE_MODEL` (see `.env.example`).
- **Gemini's free tier**: Google uses free-tier prompts to improve its products, and its terms have said that apps serving users in the EU, UK or Switzerland must use paid service. Read the current Gemini API terms before opening the site to those regions.
- **Groq and Cloudflare**: check their current terms for public apps too.
- **Quality**: free models know less music than top paid ones, so now and then a suggested song may not exist. The Spotify and YouTube links search by name, so a miss is easy to spot.
- **Quota savers**: each visitor can build 8 playlists an hour (top of `api/playlist.js`), and repeat requests for the same song are served from a 6-hour cache. "Remix playlist" always asks the AI again.
