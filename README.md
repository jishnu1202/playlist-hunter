# Vibe Playlist

Name a song, get a playlist with the same vibe. A static page (`public/`) plus one serverless function (`api/playlist.js`) that asks free AI services for the songs. Visitors need no account, and you pay nothing.

The server tries **Gemini, then Groq, then Cloudflare Workers AI**. If one is out of free quota for the day, it moves to the next. If all three are used up, visitors see "come back tomorrow". Add one key to start; each extra key means more free playlists per day.


## Run locally

```
npm i -g vercel
cp .env.example .env     # paste your keys into .env
vercel dev
```
