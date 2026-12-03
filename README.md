# 🚀 SafarSync

> **Your AI-Powered Travel Concierge**

SafarSync is a full-stack AI travel planner. Describe a trip in natural
language and three specialist agents search live hotels and flights, build a
day-by-day itinerary, validate the budget, and return a complete plan.

---

## ✨ Features

- 🔐 JWT authentication with secure HTTP-only cookies
- 👤 User dashboard with saved trip history
- ✍️ Natural-language trip planning
- 🤖 Multi-agent LangGraph pipeline (Hotel, Flight, Itinerary, Critic, Composer)
- 🏨 Live hotel recommendations via SerpAPI Google Hotels
- ✈️ Live flight recommendations via SerpAPI Google Flights
- 💰 Deterministic budget validation (nights, rooms, travellers, activities)
- 📅 Day-wise itinerary with estimated activity costs
- 💡 AI-generated trip summary and travel tips
- 🗂 Resume in-progress conversations and revisit saved plans

---

## 🏗️ Architecture

```text
Next.js Frontend
        │
        ▼
Express.js Backend  ──►  MongoDB Atlas
        │
        ▼  (X-Service-Token)
FastAPI AI Service
        │
        ▼
LangGraph + LangChain
        │
        ├── NVIDIA Nemotron (planner / itinerary / composer / critic)
        └── SerpAPI (live hotels + flights)
```

The AI service is stateless: the backend stores the conversation and sends the
history with every request. This avoids in-memory checkpoints and cross-user
thread collisions.

---

## 🛠️ Tech Stack

**Frontend:** Next.js 16, React 19, Tailwind CSS, Framer Motion
**Backend:** Node.js, Express 5, MongoDB, Mongoose, JWT
**AI Service:** Python, FastAPI, LangGraph, LangChain, NVIDIA Nemotron, SerpAPI

---

## 📂 Project Structure

```text
safarsync/
├── docs/
├── frontend/
├── backend/
├── ai-service/
├── render.yaml
└── README.md
```

---

## 🚀 Local Setup

### Run the full app with Docker Compose

Requirements: Docker Desktop (or Docker Engine) with the Compose plugin.

1. Copy `.env.example` to `.env` and add your NVIDIA API Catalog and SerpAPI
   keys. Get an NVIDIA key from [build.nvidia.com](https://build.nvidia.com/).
   The NVIDIA key is required for the AI service to start; both keys are
   required for trip planning.
2. From the project root, run:

   ```bash
   docker compose up --build
   ```

3. Open [http://localhost:3000](http://localhost:3000). The backend is at
   `http://localhost:5000` and the AI service at `http://localhost:8000`.

Compose starts MongoDB and stores its data in the persistent `mongo-data`
volume. `docker compose down` stops the services without deleting that data.
Set a strong, unique `JWT_SECRET` in `.env` before sharing or deploying this
setup; the default is intended only for local development.

Individual service Dockerfiles are also available in `frontend/`, `backend/`,
and `ai-service/`.

### 1. AI service

```bash
cd ai-service
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app:app --reload --port 8000
```

Required environment variables:

| Key | Purpose |
| --- | --- |
| `NVIDIA_API_KEY` | NVIDIA API Catalog key for Nemotron |
| `NVIDIA_MODEL` | Optional model override; defaults to `nvidia/nemotron-3-nano-30b-a3b` |
| `SERPAPI_KEY` | Live hotel/flight search |
| `AI_SERVICE_TOKEN` | Shared secret with the backend |
| `CORS_ORIGINS` | Allowed frontend origins |

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

| Key | Purpose |
| --- | --- |
| `MONGO_DB_URI` | MongoDB Atlas connection string |
| `JWT_SECRET` | Token signing secret |
| `AI_SERVICE_URL` | AI service base URL |
| `AI_SERVICE_TOKEN` | Must match the AI service |
| `FRONTEND_URL` | Allowed CORS origin |

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

| Key | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Backend API base URL, e.g. `http://localhost:5000/api` |

Open [http://localhost:3000](http://localhost:3000).

---

## 🧪 Build & Checks

```bash
# Frontend production build
cd frontend && npm run build

# Backend syntax/import check
cd backend && node -e "import('./app.js').then(() => console.log('ok'))"

# Python syntax check
python -m compileall -q ai-service
```

---

## 📡 API Overview

### Backend

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create an account |
| `POST` | `/api/auth/login` | Log in |
| `POST` | `/api/auth/logout` | Log out |
| `GET` | `/api/auth/me` | Current user |
| `POST` | `/api/trips/plan` | Plan or continue a trip |
| `GET` | `/api/trips` | List saved trips |
| `GET` | `/api/trips/:id` | Get one trip |
| `DELETE` | `/api/trips/:id` | Delete a trip |

### AI service

| Method | Route | Description |
| --- | --- | --- |
| `POST` | `/planner/plan-trip` | Run the planning graph |
| `GET` | `/health` | Health check |

`POST /planner/plan-trip` accepts `{ prompt, history, thread_id }` and requires
`X-Service-Token` when `AI_SERVICE_TOKEN` is configured.

---

## 🚢 Deployment

See [docs/DEPLOYMENT_GUIDE_FREE_TIER.md](docs/DEPLOYMENT_GUIDE_FREE_TIER.md)
for a free-tier Render + Vercel walkthrough.

---

Contributions, suggestions, and feedback are always welcome.
