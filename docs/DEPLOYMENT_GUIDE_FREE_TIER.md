# Free-Tier Deployment Guide for SafarSync

This guide deploys the three services for free:

| Service | Platform | Root directory |
| --- | --- | --- |
| Next.js frontend | Vercel | `frontend` |
| Express backend | Render | `backend` |
| FastAPI AI service | Render | `ai-service` |

> [!WARNING]
> Render's free tier spins services down after ~15 minutes of inactivity. The
> first request after a cold start can take 50+ seconds. Retry once if the UI
> reports a timeout.

---

## Prerequisites

1. Code pushed to a GitHub repository.
2. A [Vercel](https://vercel.com/) account.
3. A [Render](https://render.com/) account.
4. A MongoDB Atlas connection string.
5. An NVIDIA API Catalog key (`NVIDIA_API_KEY`) for Nemotron.
6. A SerpAPI key (`SERPAPI_KEY`) for live hotels and flights.

---

## 1. AI Service (Render)

1. **New → Web Service**, connect the repository.
2. Configure:
   - **Name**: `safarsync-ai-service`
   - **Root Directory**: `ai-service`
   - **Runtime**: Python 3
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn app:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/health`
3. Environment variables:

   | Key | Value |
   | --- | --- |
   | `NVIDIA_API_KEY` | NVIDIA API Catalog key |
   | `NVIDIA_MODEL` | Nemotron model ID |
   | `SERPAPI_KEY` | SerpAPI key |
   | `AI_SERVICE_TOKEN` | A long random secret (shared with the backend) |
   | `CORS_ORIGINS` | Your Vercel URL, e.g. `https://safarsync.vercel.app` |
   | `LOG_LEVEL` | `INFO` |

4. Deploy and copy the service URL, e.g.
   `https://safarsync-ai-service.onrender.com`.

> The AI service is stateless. Conversation history is sent by the backend on
> every request, so no database or persistent checkpointer is required.

---

## 2. Backend (Render)

1. **New → Web Service**, connect the repository.
2. Configure:
   - **Name**: `safarsync-backend`
   - **Root Directory**: `backend`
   - **Runtime**: Node
   - **Build Command**: `npm ci`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
3. Environment variables:

   | Key | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `MONGO_DB_URI` | MongoDB Atlas connection string |
   | `JWT_SECRET` | A long random secret |
   | `AI_SERVICE_URL` | URL from step 1 |
   | `AI_SERVICE_TOKEN` | The same secret used by the AI service |
   | `AI_SERVICE_TIMEOUT_MS` | `180000` |
   | `FRONTEND_URL` | Your Vercel URL |

4. Deploy and copy the backend URL, e.g.
   `https://safarsync-backend.onrender.com`.

> CORS is locked to `FRONTEND_URL` (plus localhost in development). Do **not**
> use `origin: "*"` together with `credentials: true`.

---

## 3. Frontend (Vercel)

1. **Add New → Project**, import the repository.
2. Framework preset: **Next.js**.
3. **Root Directory**: `frontend`.
4. Environment variable:

   | Key | Value |
   | --- | --- |
   | `NEXT_PUBLIC_API_URL` | `<backend-url>/api` |

5. Deploy.

---

## 4. Verify

1. Open the Vercel URL and sign up.
2. Create a trip such as:
   `3-day trip to Goa for 2 people under ₹25,000`.
3. Confirm that hotels, flights, the itinerary, the summary, and travel tips
   all render.
4. Check Render logs if a request fails:
   - Backend: CORS, `JWT_SECRET`, `MONGO_DB_URI`, `AI_SERVICE_URL`.
   - AI service: `NVIDIA_API_KEY`, `SERPAPI_KEY`, `AI_SERVICE_TOKEN`.

---

## Local Development

```bash
# AI service
cd ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8000

# Backend
cd backend
npm install
npm run dev

# Frontend
cd frontend
npm install
npm run dev
```

Copy each `.env.example` to `.env` and fill in the values. Generate one shared
secret for `AI_SERVICE_TOKEN` and use it in both the backend and AI service.
