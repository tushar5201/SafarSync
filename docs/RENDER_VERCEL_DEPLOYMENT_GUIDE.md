# SafarSync Render + Vercel Deployment Guide

This project is a monorepo with three apps:

- `frontend`: Next.js app for Vercel
- `backend`: Express API for Render
- `ai-service`: FastAPI AI service for Render

Deploy in this order: AI service, backend, frontend, then update cross-service URLs.

## 1. Required Accounts And Secrets

Create these before deploying:

- GitHub repository containing this project
- MongoDB Atlas database
- NVIDIA API Catalog key for Nemotron
- SerpAPI key
- Render account
- Vercel account

Never commit real `.env` files. Use the checked-in `.env.example` files as templates.

## 2. Deploy The AI Service On Render

Create a new Render Web Service from the GitHub repo.

Use these settings:

| Setting | Value |
| --- | --- |
| Name | `safarsync-ai-service` |
| Runtime | Python |
| Root Directory | `ai-service` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app:app --host 0.0.0.0 --port $PORT` |
| Plan | Free, or paid if you want fewer cold starts |

Environment variables:

```env
NVIDIA_API_KEY=your-nvidia-api-catalog-key
NVIDIA_MODEL=nvidia/nemotron-3-nano-30b-a3b
SERPAPI_KEY=your-serpapi-key
CORS_ORIGINS=https://your-frontend.vercel.app
```

After deploy, open:

```text
https://your-ai-service.onrender.com/health
```

Expected response:

```json
{"status":"ok"}
```

Copy the AI service URL. You need it for the backend.

## 3. Deploy The Backend On Render

Create another Render Web Service from the same GitHub repo.

Use these settings:

| Setting | Value |
| --- | --- |
| Name | `safarsync-backend` |
| Runtime | Node |
| Root Directory | `backend` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Plan | Free, or paid if you want fewer cold starts |

Environment variables:

```env
NODE_ENV=production
MONGO_DB_URI=mongodb+srv://USER:PASSWORD@CLUSTER/safarsync?retryWrites=true&w=majority
JWT_SECRET=generate-a-long-random-secret
AI_SERVICE_URL=https://your-ai-service.onrender.com
FRONTEND_URL=https://your-frontend.vercel.app
```

Generate a strong JWT secret locally:

```bash
openssl rand -hex 32
```

After deploy, open:

```text
https://your-backend.onrender.com/health
```

Expected response:

```json
{"status":"ok"}
```

Copy the backend URL. You need it for the frontend.

## 4. Deploy The Frontend On Vercel

Import the same GitHub repo into Vercel.

Use these settings:

| Setting | Value |
| --- | --- |
| Framework Preset | Next.js |
| Root Directory | `frontend` |
| Install Command | default or `npm ci` |
| Build Command | default or `npm run build` |
| Output Directory | default |

Environment variable:

```env
NEXT_PUBLIC_API_URL=https://your-backend.onrender.com/api
```

Deploy the project. After Vercel gives you the production URL, return to Render and update:

- Backend `FRONTEND_URL=https://your-frontend.vercel.app`
- AI service `CORS_ORIGINS=https://your-frontend.vercel.app`

Redeploy both Render services after changing environment variables.

## 5. MongoDB Atlas Settings

In MongoDB Atlas:

1. Create a database user.
2. Add a network access rule.
3. For quick Render deployment, allow `0.0.0.0/0`.
4. Use a strong password and URL-encode special characters in the connection string.

`0.0.0.0/0` is convenient for hosted platforms with changing outbound IPs, but it is less restrictive. Use Atlas controls and strong credentials.

## 6. Cookie And CORS Notes

The frontend and backend are on different domains, so login depends on cross-site cookies.

The backend now uses:

- `FRONTEND_URL` / `CLIENT_URL` / `CORS_ORIGIN` for allowed origins
- `SameSite=None` and `Secure` cookies in production
- `withCredentials: true` in the frontend Axios client

Use HTTPS URLs in production. Browser cookies with `SameSite=None` require `Secure`.

## 7. Local Development

Create local env files from the examples:

```bash
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
cp frontend/.env.example frontend/.env.local
```

Run each service:

```bash
cd ai-service
pip install -r requirements.txt
python run.py
```

```bash
cd backend
npm ci
npm run dev
```

```bash
cd frontend
npm ci
npm run dev
```

Open:

```text
http://localhost:3000
```

## 8. Smoke Test After Deployment

Test in this order:

1. `https://your-ai-service.onrender.com/health`
2. `https://your-backend.onrender.com/health`
3. Open the Vercel frontend.
4. Sign up with a new user.
5. Log out and log in again.
6. Create a trip with missing fields and confirm the AI asks a clarification question.
7. Create a complete trip and confirm it is saved in the dashboard.

Example complete prompt:

```text
Plan a 3-day trip from Mumbai to Goa for 2 people under 25000 rupees, comfort and leisure style.
```

## 9. Common Issues

If login succeeds in the network tab but the dashboard still says unauthenticated:

- Confirm backend `NODE_ENV=production`.
- Confirm backend `FRONTEND_URL` exactly matches the Vercel URL, including `https://`.
- Confirm frontend `NEXT_PUBLIC_API_URL` exactly equals `https://your-backend.onrender.com/api`.
- Redeploy Vercel after changing `NEXT_PUBLIC_API_URL`, because Next.js public env vars are included at build time.

If backend cannot reach AI service:

- Confirm `AI_SERVICE_URL` has no trailing slash, for example `https://your-ai-service.onrender.com`.
- Open `/health` on the AI service.
- Check Render logs for missing `NVIDIA_API_KEY` or `SERPAPI_KEY`.

If deployment is slow:

- Render free web services can sleep when idle.
- The first request after sleep can be slow.
- The AI service can also be slow because it calls Nemotron and SerpAPI.

## 10. Official References

- Render monorepo root directories: https://render.com/docs/monorepo-support
- Render Express deployment: https://render.com/docs/deploy-node-express-app
- Render FastAPI deployment: https://render.com/docs/deploy-fastapi
- Render web service port binding: https://render.com/docs/web-services
- Vercel build and root directory settings: https://vercel.com/docs/builds/configure-a-build
- Next.js deployment scripts: https://nextjs.org/docs/app/getting-started/deploying
