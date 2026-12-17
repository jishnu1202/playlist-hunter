# Vibe Playlist

Name a song, get a playlist with the same vibe. A static page (`public/`) plus one serverless function (`api/playlist.js`) that asks free AI services for the songs. Visitors need no account, and you pay nothing.

The server tries **Gemini, then Groq, then Cloudflare Workers AI**. If one is out of free quota for the day, it moves to the next. If all three are used up, visitors see "come back tomorrow". Add one key to start; each extra key means more free playlists per day.

## 1. Get free keys (all without a credit card)

- **Gemini**: https://aistudio.google.com/apikey, create a key. Env var: `GEMINI_API_KEY`
- **Groq**: https://console.groq.com/keys, create a key. Env var: `GROQ_API_KEY`
- **Cloudflare Workers AI**: sign in at https://dash.cloudflare.com, open AI, then Workers AI, then "Use REST API" to create an API token. Copy your Account ID too. Env vars: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Stay on the free Workers plan: when the daily allowance ends, requests simply fail instead of billing you.

## 2. Deploy (about 10 minutes)

1. Put this folder on GitHub (new repository, upload these files).
2. On https://vercel.com (free account), choose New Project, pick the repository, leave settings as they are.
3. In the project's Settings, Environment Variables, add the keys from step 1, then redeploy.
4. Open the URL Vercel gives you. Add your own domain under Settings, Domains if you want.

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
