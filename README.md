# HustleBoard (frontend)

Frontend for **HustleBoard**: campus gigs and services for ACU students.
Find a student who can do it. Built for the HatchDev (Nithub)
assignment: Dockerfile + Render backend + CORS restricted to this
frontend only.

- Backend repo: https://github.com/natureloved/hustleboard-api
- Backend API (Render): https://hustleboard-api-dijr.onrender.com
- This frontend (Vercel): https://hustleboard-web.vercel.app

## Stack

React + TypeScript + Vite. Homepage, board and seller dashboard
(My gigs) are hash-routed. Sellers sign in with Google; buyers browse
and chat with no account. Phone numbers are never shown on cards; the
Chat on WhatsApp tear-off asks the backend for the contact link and a
handshake code.

## Run locally

```bash
npm install
cp .env.example .env   # VITE_API_URL=http://localhost:3000
npm run dev            # http://localhost:5173
```

The backend must allow this origin: start it with
`FRONTEND_URL=http://localhost:5173`.

## Deploy on Vercel

1. Import this repo into Vercel (framework preset: Vite, auto-detected).
2. Environment variable: `VITE_API_URL` = the Render backend URL,
   no trailing slash (e.g. `https://hustleboard-api.onrender.com`).
3. Deploy, then set the backend's `FRONTEND_URL` on Render to this
   site's exact Vercel URL so CORS allows this frontend, and only it.

Note: Render's free tier sleeps when idle, so the first load after a
quiet period can take about 30 to 60 seconds while the backend wakes.
