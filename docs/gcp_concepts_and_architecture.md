# SafarSync GCP Concepts And Architecture

This document explains what SafarSync is, what each part of the project does, what "agents" mean in this codebase, and how the pieces should be deployed on Google Cloud Platform (GCP).

Read this first if this is your first GCP deployment. The second document, `docs/gcp_deployment_guide.md`, is the command-by-command guide.

## 1. What SafarSync Contains

SafarSync is not one single app. It is a full-stack application made of three services:

| Part | Folder | Technology | Main job |
| --- | --- | --- | --- |
| Frontend | `frontend/` | Next.js + React | Shows pages in the browser: signup, login, dashboard, trip planner, trip details |
| Backend API | `backend/` | Node.js + Express | Handles auth, cookies, users, saved trips, MongoDB, and calls the AI service |
| AI service | `ai-service/` | FastAPI + LangGraph + NVIDIA Nemotron | Runs the travel-planning agent graph and returns trip plans |

There is also a database:

| Part | Current choice | Main job |
| --- | --- | --- |
| Database | MongoDB Atlas | Stores users, login identity, trip prompt history, clarification state, and final trip plans |

MongoDB Atlas is a hosted MongoDB service. For this beginner GCP deployment, you do not need to install MongoDB on your GCE VM.

## 2. Request Flow

When a user plans a trip, the flow is:

```text
Browser
  |
  | opens website
  v
Next.js frontend
  |
  | POST /api/trips/plan
  v
Express backend
  |
  | reads JWT cookie
  | reads/writes MongoDB trip session
  | POST /planner/plan-trip
  v
FastAPI AI service
  |
  | runs LangGraph agents
  | calls NVIDIA Nemotron and SerpAPI
  v
Express backend
  |
  | saves final plan in MongoDB
  v
Next.js frontend
  |
  v
User sees itinerary, hotels, flights, and summary
```

## 3. What The Backend Does

The backend is the trusted application server. It runs from `backend/server.js` and listens on `PORT`, defaulting to `5000`.

Important backend responsibilities:

- Connect to MongoDB using `MONGO_DB_URI`.
- Create users and verify passwords.
- Generate JWT auth cookies using `JWT_SECRET`.
- Protect trip routes with `backend/middleware/auth.middleware.js`.
- Store trips in the `Trip` model.
- Call the AI service using `AI_SERVICE_URL`.

Important backend routes:

| Route | Purpose |
| --- | --- |
| `POST /api/auth/signup` | Create account |
| `POST /api/auth/login` | Login and set JWT cookie |
| `POST /api/auth/logout` | Clear auth cookie |
| `GET /api/auth/me` | Return current logged-in user |
| `POST /api/trips/plan` | Send trip prompt to AI service |
| `GET /api/trips` | List saved trips |
| `GET /api/trips/:id` | Get one saved trip |
| `DELETE /api/trips/:id` | Delete one trip |

## 4. What The Frontend Does

The frontend is the browser application. It runs from `frontend/` and listens on port `3000` when started with `npm start`.

Important frontend pages:

| Page | File | Purpose |
| --- | --- | --- |
| `/` | `frontend/src/app/page.js` | Landing page |
| `/signup` | `frontend/src/app/(auth)/signup/page.js` | Signup UI |
| `/login` | `frontend/src/app/(auth)/login/page.js` | Login UI |
| `/dashboard` | `frontend/src/app/dashboard/page.js` | Shows saved trips |
| `/trip/new` | `frontend/src/app/trip/new/page.js` | Chat-style trip planner |
| `/trip/[id]` | `frontend/src/app/trip/[id]/page.js` | Final trip detail page |

Important deployment warning:

`frontend/src/lib/axios.js` currently points to `http://localhost:5000/api`. That works only on your own computer during local development. After deployment, a visitor's browser will treat `localhost` as the visitor's computer, not your GCP server.

Before production deployment, change the frontend API base URL to use an environment variable or same-domain `/api`.

Recommended production-friendly version:

```js
import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "/api",
  withCredentials: true,
});

export default api;
```

Then in production you can set:

```env
NEXT_PUBLIC_API_URL=/api
```

## 5. What The AI Service Does

The AI service is the Python service. It runs from `ai-service/app.py` using FastAPI and listens on port `8000`.

Important AI route:

| Route | Purpose |
| --- | --- |
| `POST /planner/plan-trip` | Runs the travel agent graph and returns clarification or completed plan |

The backend calls this route. Normal users should not call the AI service directly.

## 6. What The Agents Are

In this project, an agent is a focused AI step inside a LangGraph workflow. It is not a separate server for each agent. All agents run inside the single FastAPI AI service.

The current LangGraph is built in `ai-service/graph/builder.py`.

Agent flow:

```text
START
  |
  v
supervisor
  |
  v
planner
  |
  v
router
  |
  | if required fields are missing
  v
clarification -> END

router
  |
  | if enough info exists
  v
planning
  |
  | fan out
  v
hotel      flight      itinerary
  |          |             |
  +----------+-------------+
             |
             v
           critic
             |
             | if invalid
             v
            END
             |
             | if valid
             v
          composer
             |
             v
            END
```

Agent responsibilities:

| Agent/node | File | Purpose |
| --- | --- | --- |
| Supervisor | `agents/supervisor.py` | Starts the planning flow |
| Planner | `agents/planner.py` | Extracts departure, destination, duration, budget, travelers, and travel style |
| Router | `agents/router.py` | Decides whether to ask for clarification or continue |
| Clarification | `agents/clarification.py` | Builds questions for missing fields |
| Hotel | `agents/hotel.py` | Uses SerpAPI Google Hotels through `tools/hotel_search.py` |
| Flight | `agents/flight.py` | Uses SerpAPI Google Flights through `tools/flight_search.py` |
| Itinerary | `agents/itinerary.py` | Uses NVIDIA Nemotron to create day-wise itinerary |
| Critic | `agents/critic.py` | Checks whether hotels and flights fit the budget |
| Composer | `agents/composer.py` | Combines specialist outputs into the final travel plan |

Required trip fields:

- `departure`
- `destination`
- `duration_days`
- `budget`
- `travelers`
- `travel_style`

If any required field is missing, the AI service returns `clarification_needed` instead of creating the full trip plan.

## 7. Is This AgentOps?

Yes, partly.

"AgentOps" means the operational work needed to run AI agents reliably in production. It includes:

- Deploying the AI agent service.
- Managing API keys for NVIDIA Nemotron and SerpAPI.
- Monitoring agent errors.
- Tracking token usage and API cost.
- Observing prompts, traces, and agent decisions.
- Handling failures from external APIs.
- Keeping user data and secrets secure.

This project already has an agent architecture with LangGraph. It does not yet have a complete AgentOps platform around it.

For a first deployment, you can run the AI service on the same Compute Engine (GCE) VM as the backend and frontend. Later, when traffic grows, you can move it to its own container/service (like Cloud Run) and add tools like LangSmith, Cloud Logging dashboards, retries, queues, and persistent LangGraph checkpoints.

## 8. Important Current Limitations

These are not blockers for a beginner deployment, but you should understand them.

### Frontend and backend URLs need production configuration

The frontend and backend currently contain local development URLs:

- Frontend API base URL: `http://localhost:5000/api`
- Backend CORS origin: `http://localhost:3000`

For GCP, use environment variables or same-domain routing through Nginx.

### AI graph checkpoint memory is in-memory

`ai-service/graph/memory.py` uses `MemorySaver`.

That means LangGraph checkpoint memory is stored in the Python process memory. If the AI service restarts, that graph memory disappears.

The Express backend still stores `promptHistory` in MongoDB, so the app can rebuild context by sending the full prompt history to the AI service. For a stronger production system, replace in-memory checkpoints with persistent storage.

### External API calls can fail

The hotel and flight tools call SerpAPI. The LLM calls NVIDIA Nemotron. Network problems, invalid keys, rate limits, or quota limits can cause trip planning to fail.

Production AgentOps should monitor:

- NVIDIA API failures
- SerpAPI failures
- Slow responses
- Rate limits
- Cost spikes

### Docker Compose is available for local development

The repository includes Dockerfiles and a `docker-compose.yml` for running the
app locally. This GCP guide uses direct VM installation with Node.js, Python,
PM2, systemd, and Nginx; it does not describe a Docker-based GCP deployment.

## 9. Recommended First GCP Architecture

For a first-time deployment, keep it simple:

```text
Internet
  |
  v
GCP Compute Engine Ubuntu VM
  |
  +-- Nginx on ports 80/443
        |
        +-- /        -> Next.js frontend on 127.0.0.1:3000
        +-- /api     -> Express backend on 127.0.0.1:5000
        +-- /ai      -> FastAPI AI service on 127.0.0.1:8000, optional internal testing only

MongoDB Atlas
  ^
  |
Express backend connects using MONGO_DB_URI

NVIDIA Nemotron API and SerpAPI
  ^
  |
FastAPI AI service connects using API keys
```

Why this is good for the first deployment:

- Only one GCP VM to understand.
- No Docker, Cloud Run, load balancer, VPC complexity, or Kubernetes.
- Easy to SSH into the machine and debug.
- Good enough for a portfolio, demo, college project, or early MVP.

## 10. What GCP Services You Need First

| GCP service | Why you need it |
| --- | --- |
| GCP Account | To access Google Cloud services |
| GCP Project | A container for all your cloud resources |
| Billing Budget | To avoid surprise charges |
| Compute Engine (GCE) | The virtual Ubuntu VM running the app |
| VPC Firewall Rules | Firewall rules for HTTP and HTTPS |
| Static External IP | Permanent IP address for the server |
| Cloud DNS or another DNS | Points your domain to the VM |
| Cloud Logging | View server logs and basic metrics |

You do not need these for the first deployment:

- Cloud Run
- GKE (Kubernetes Engine)
- Cloud Load Balancing
- Cloud SQL
- Cloud Storage / CDN
- API Gateway
- Cloud Functions

Those are useful later, not necessary on day one.

## 11. Environment Variables

Backend environment variables:

```env
NODE_ENV=production
PORT=5000
MONGO_DB_URI=mongodb+srv://...
JWT_SECRET=replace-with-a-long-random-secret
AI_SERVICE_URL=http://127.0.0.1:8000
CLIENT_URL=https://your-domain.com
```

Frontend environment variables:

```env
NEXT_PUBLIC_API_URL=/api
```

AI service environment variables:

```env
NVIDIA_API_KEY=your-nvidia-api-catalog-key
NVIDIA_MODEL=nvidia/nemotron-3-nano-30b-a3b
SERPAPI_KEY=your-serpapi-key

# Optional later if you enable LangSmith tracing
LANGSMITH_TRACING=true
LANGSMITH_API_KEY=your-langsmith-api-key
LANGSMITH_PROJECT=safarsync-production
```

## 12. Deployment Strategy Choices

### Recommended now: single Compute Engine VM

Use this for:

- First deployment
- Learning GCP
- Demo project
- Low traffic
- Simple debugging

This is what the deployment guide uses.

### Better later: split services

When the app grows:

- Frontend: Firebase Hosting or Cloud Run
- Backend: Cloud Run
- AI service: Cloud Run
- Secrets: Secret Manager
- Logs: Cloud Logging
- Tracing: LangSmith
- Database: MongoDB Atlas with restricted IP access

Do not start there unless you already know GCP. First make the simple VM version work.

## 13. Production Checklist

Before calling the deployment production-ready:

- Use HTTPS.
- Use a real domain.
- Store secrets only in `.env` files or a secret manager, never in Git.
- Keep only ports `22`, `80`, and `443` open publicly.
- Keep backend and AI service bound to `127.0.0.1`.
- Configure frontend API URL for production.
- Configure backend CORS for production.
- Confirm MongoDB Atlas network access.
- Test signup, login, dashboard, trip planning, clarification, and trip detail.
- Check PM2 and systemd restart after reboot.
- Watch NVIDIA Nemotron and SerpAPI usage/cost.

Next, follow `docs/gcp_deployment_guide.md`.
