# Complete GCP Deployment Guide For SafarSync

This guide takes you from zero GCP setup to a live SafarSync deployment with:

- Next.js frontend
- Express backend
- FastAPI AI service
- MongoDB Atlas database
- NVIDIA Nemotron API
- SerpAPI
- Nginx reverse proxy
- HTTPS with Let's Encrypt

The recommended beginner architecture is one Ubuntu Compute Engine (GCE) VM instance running all three services.

## 0. What You Need Before Starting

You need:

- A laptop with internet access.
- Your SafarSync code pushed to GitHub.
- A MongoDB Atlas account.
- An NVIDIA API Catalog key.
- A SerpAPI key.
- A domain name, strongly recommended for HTTPS login cookies.
- Around 2 to 4 hours for the first deployment.

Recommended server size:

- Start with `e2-medium` (2 vCPUs, 4 GB RAM) if possible.
- `e2-micro` can work for learning, but Next.js build plus Python AI packages may run out of memory.

## 1. Create And Secure Your GCP Account

### Step 1. Create the GCP account

1. Open [https://console.cloud.google.com](https://console.cloud.google.com).
2. Sign in with your Google account.
3. Accept the Terms of Service.
4. Set up a billing account. GCP often offers a free trial with credits for new users.

GCP asks for a card. That is normal. You can stay low-cost if you stop unused resources and set billing alerts.

### Step 2. Create a new Project

1. In the top navigation bar, click the project drop-down.
2. Click `New Project`.
3. Name it something like `safarsync-prod`.
4. Click `Create`.
5. Make sure the new project is selected in the top bar.

### Step 3. Create a billing budget

1. Open the navigation menu (hamburger icon).
2. Go to `Billing` -> `Budgets & alerts`.
3. Click `Create budget`.
4. Name it (e.g., `SafarSync Budget`).
5. Set a monthly budget, for example `$10` or `$20`.
6. Add your email for alerts at 50%, 90%, and 100%.

This is important. Cloud mistakes are usually billing mistakes before they are technical mistakes.

## 2. Prepare MongoDB Atlas

SafarSync uses MongoDB through Mongoose. The backend expects:

```env
MONGO_DB_URI=mongodb+srv://...
```

### Step 1. Create MongoDB Atlas account

1. Open [https://www.mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Create an account.
3. Create a free or low-cost cluster.
4. Choose a nearby region (ideally matching your GCP region).

### Step 2. Create a database user

1. Go to `Database Access`.
2. Add a new database user.
3. Use a strong password.
4. Save the username and password.

### Step 3. Allow network access

For the first deployment:

1. Go to `Network Access`.
2. Add IP address.
3. Temporarily allow `0.0.0.0/0`.

After your GCP Static IP is ready, replace this with your VM's Static IP for better security.

### Step 4. Copy the connection string

1. Go to your cluster.
2. Click `Connect`.
3. Choose `Drivers`.
4. Copy the MongoDB URI.
5. Replace `<password>` with the database user's password.

Example:

```env
MONGO_DB_URI=mongodb+srv://safarsync_user:YOUR_PASSWORD@cluster0.xxxxx.mongodb.net/safarsync?retryWrites=true&w=majority
```

## 3. Get API Keys

### NVIDIA API Catalog key

The AI service uses `langchain-openai` with NVIDIA's OpenAI-compatible API
endpoint and reads `NVIDIA_API_KEY`.

1. Open [NVIDIA API Catalog](https://build.nvidia.com/).
2. Sign in, open your API Keys page, and generate an API key.
3. Save it as `NVIDIA_API_KEY` in the AI service `.env`.

### SerpAPI key

Hotel and flight tools use SerpAPI.

1. Open [https://serpapi.com](https://serpapi.com).
2. Create an account.
3. Copy your API key.
4. Save it as `SERPAPI_KEY`.

## 4. Fix Production URL Configuration

Before deploying, make the app configurable for production.

### Frontend API URL

Current file:

```text
frontend/src/lib/axios.js
```

Recommended content:

```js
import axios from "axios";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "/api",
  withCredentials: true,
});

export default api;
```

Why:

- Local hardcoded `http://localhost:5000/api` breaks in a deployed browser.
- `/api` lets Nginx route frontend browser requests to the backend on the same domain.

### Backend CORS

Current file:

```text
backend/app.js
```

Recommended CORS idea:

```js
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";

app.use(
  cors({
    origin: allowedOrigin,
    credentials: true,
  })
);
```

Why:

- In local development, frontend is `http://localhost:3000`.
- In production, frontend is `https://your-domain.com`.
- Because login uses cookies, CORS and credentials must be correct.

## 5. Launch Compute Engine VM

### Step 1. Enable Compute Engine API

1. Open GCP Console.
2. Search for `Compute Engine`.
3. Click `Enable` if prompted.

### Step 2. Create the VM instance

1. Go to `Compute Engine` -> `VM instances`.
2. Click `Create Instance`.

Use:

| Setting | Value |
| --- | --- |
| Name | `safarsync-prod` |
| Region/Zone | Choose one close to you |
| Machine configuration | General-purpose, `e2-medium` recommended |
| Boot disk | Ubuntu 24.04 LTS (x86/64), 20 GB Balanced persistent disk |
| Firewall | Check both `Allow HTTP traffic` and `Allow HTTPS traffic` |

### Step 3. Launch instance

Click `Create`. Wait a minute or two for the instance to start.

## 6. Allocate Static External IP

A static IP gives your VM a permanent IP address so it doesn't change on reboot.

1. Search for `VPC network` -> `IP addresses`.
2. Click `Reserve external static IP address`.
3. Name it `safarsync-ip`.
4. Region: Same as your VM instance.
5. Attached to: `safarsync-prod`.
6. Click `Reserve`.

Use this IP for DNS.

## 7. Point Domain To VM

If your domain is from a provider like Google Domains, GoDaddy, or Namecheap:

1. Open your domain provider's DNS settings.
2. Create an `A` record for `@` (or leave the name blank) pointing to your Static External IP.
3. Create another `A` record for `www` pointing to your Static External IP.

DNS can take a few minutes to a few hours to propagate.

## 8. SSH Into The Server

The easiest way to connect to your VM is directly from the GCP Console.

1. Go to `Compute Engine` -> `VM instances`.
2. Find your `safarsync-prod` instance.
3. Under the `Connect` column, click the `SSH` button.
4. A browser-based terminal window will open, logged in as your Google Cloud user (or standard linux user).

If you prefer to use your local terminal, you can install the Google Cloud CLI and run:

```powershell
gcloud compute ssh safarsync-prod
```

## 9. Install Server Software

Run these on the GCP Ubuntu server.

Update packages:

```bash
sudo apt update
sudo apt upgrade -y
```

Install basic tools:

```bash
sudo apt install -y git curl build-essential nginx python3 python3-pip python3-venv
```

Install Node.js 20:

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

Check versions:

```bash
node -v
npm -v
python3 --version
nginx -v
```

Install PM2:

```bash
sudo npm install -g pm2
```

## 10. Clone SafarSync

From the VM terminal:

```bash
cd ~
git clone https://github.com/YOUR_USERNAME/SafarSync.git
cd SafarSync
```

If your repository is private, GitHub may ask for credentials. Use a GitHub Personal Access Token instead of your GitHub password.

## 11. Create Backend Environment File

Create:

```bash
nano ~/SafarSync/backend/.env
```

Paste:

```env
NODE_ENV=production
PORT=5000
MONGO_DB_URI=mongodb+srv://YOUR_USER:YOUR_PASSWORD@YOUR_CLUSTER/safarsync?retryWrites=true&w=majority
JWT_SECRET=replace-this-with-a-long-random-secret
AI_SERVICE_URL=http://127.0.0.1:8000
CLIENT_URL=https://your-domain.com
```

Generate a strong JWT secret:

```bash
openssl rand -hex 32
```

Use that output as `JWT_SECRET`.

Save nano:

- Press `Ctrl + O`
- Press `Enter`
- Press `Ctrl + X`

## 12. Install And Start Backend

```bash
cd ~/SafarSync/backend
npm ci
pm2 start server.js --name safarsync-backend
```

Check:

```bash
pm2 status
curl http://127.0.0.1:5000/
```

Expected result:

```json
{
  "success": true,
  "message": "SafarSync Backend is running ..."
}
```

## 13. Create AI Service Environment File

Create:

```bash
nano ~/SafarSync/ai-service/.env
```

Paste:

```env
NVIDIA_API_KEY=your-nvidia-api-catalog-key
NVIDIA_MODEL=nvidia/nemotron-3-nano-30b-a3b
SERPAPI_KEY=your-serpapi-key
```

Optional LangSmith tracing later:

```env
LANGSMITH_TRACING=true
LANGSMITH_API_KEY=your-langsmith-api-key
LANGSMITH_PROJECT=safarsync-production
```

Save nano.

## 14. Install And Start AI Service

Install dependencies:

```bash
cd ~/SafarSync/ai-service
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

Create a systemd service. **Note: replace `YOUR_USER` with the actual linux username you see when you type `whoami`.** For Google Cloud browser SSH, it is usually your email username (e.g., `jay_smith`):

```bash
sudo nano /etc/systemd/system/safarsync-ai.service
```

Paste, replacing `YOUR_USER`:

```ini
[Unit]
Description=SafarSync FastAPI AI Service
After=network.target

[Service]
User=YOUR_USER
Group=www-data
WorkingDirectory=/home/YOUR_USER/SafarSync/ai-service
EnvironmentFile=/home/YOUR_USER/SafarSync/ai-service/.env
ExecStart=/home/YOUR_USER/SafarSync/ai-service/venv/bin/uvicorn app:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Start it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable safarsync-ai
sudo systemctl start safarsync-ai
```

Check:

```bash
sudo systemctl status safarsync-ai
curl http://127.0.0.1:8000/
```

Expected result:

```json
{
  "success": true,
  "message": "SafarSync AI Service is Running ..."
}
```

## 15. Create Frontend Environment File

Create:

```bash
nano ~/SafarSync/frontend/.env.production
```

Paste:

```env
NEXT_PUBLIC_API_URL=/api
```

Save nano.

## 16. Install, Build, And Start Frontend

```bash
cd ~/SafarSync/frontend
npm ci
npm run build
pm2 start npm --name safarsync-frontend -- start
```

Check:

```bash
pm2 status
curl http://127.0.0.1:3000/
```

If `npm run build` fails due to memory on a tiny instance, stop extra processes or resize your VM to `e2-medium`.

## 17. Make PM2 Restart After Server Reboot

Run:

```bash
pm2 save
pm2 startup systemd
```

PM2 will print a command starting with `sudo env PATH=...`. Copy that printed command and run it.

Then run:

```bash
pm2 save
```

## 18. Configure Nginx

Create a site config:

```bash
sudo nano /etc/nginx/sites-available/safarsync
```

Paste this, replacing `your-domain.com` with your real domain:

```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

    client_max_body_size 10M;

    location /api/ {
        proxy_pass http://127.0.0.1:5000/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /ai/ {
        proxy_pass http://127.0.0.1:8000/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable the site:

```bash
sudo ln -s /etc/nginx/sites-available/safarsync /etc/nginx/sites-enabled/safarsync
```

Remove default site if it exists:

```bash
sudo rm -f /etc/nginx/sites-enabled/default
```

Test and restart:

```bash
sudo nginx -t
sudo systemctl restart nginx
```

Open:

```text
http://your-domain.com
```

You should see the SafarSync frontend.

## 19. Enable HTTPS

This matters because the backend sets cookies with `secure: true` when `NODE_ENV=production`.

Install Certbot:

```bash
sudo apt install -y certbot python3-certbot-nginx
```

Run:

```bash
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

Choose the redirect option when Certbot asks. That redirects HTTP to HTTPS.

Test renewal:

```bash
sudo certbot renew --dry-run
```

Open:

```text
https://your-domain.com
```

## 20. Test The Full Application

Test in this order:

1. Open `https://your-domain.com`.
2. Create a new user from signup.
3. Confirm you land in the dashboard.
4. Click `Plan New Trip`.
5. Try a prompt with missing fields:

```text
Plan a trip to Goa
```

Expected: the AI asks for missing details.

6. Try a complete prompt:

```text
Plan a 3-day trip from Mumbai to Goa for 2 people under 25000 rupees, comfort and leisure style.
```

Expected: the app creates hotels, flights, itinerary, and final summary.

7. Open the trip detail page.
8. Refresh the page and confirm the trip still loads from MongoDB.
9. Log out and log back in.

## 21. Useful Debugging Commands

Check running Node apps:

```bash
pm2 status
```

Backend logs:

```bash
pm2 logs safarsync-backend
```

Frontend logs:

```bash
pm2 logs safarsync-frontend
```

AI service logs:

```bash
sudo journalctl -u safarsync-ai -f
```

Nginx logs:

```bash
sudo tail -f /var/log/nginx/error.log
```

Restart backend:

```bash
pm2 restart safarsync-backend
```

Restart frontend:

```bash
pm2 restart safarsync-frontend
```

Restart AI service:

```bash
sudo systemctl restart safarsync-ai
```

Restart Nginx:

```bash
sudo systemctl restart nginx
```

Check local service health:

```bash
curl http://127.0.0.1:3000/
curl http://127.0.0.1:5000/
curl http://127.0.0.1:8000/
```

Check public routing:

```bash
curl https://your-domain.com
curl https://your-domain.com/api/
curl https://your-domain.com/ai/
```

## 22. Common Problems And Fixes

### Frontend loads but API calls fail

Likely causes:

- `frontend/src/lib/axios.js` still uses `http://localhost:5000/api`.
- `NEXT_PUBLIC_API_URL` was missing when `npm run build` was run.
- Nginx `/api/` route is wrong.
- Backend is not running.

Fix:

```bash
cd ~/SafarSync/frontend
npm run build
pm2 restart safarsync-frontend
```

Then check backend:

```bash
pm2 logs safarsync-backend
```

### Login works locally but not on GCP

Likely causes:

- You are using HTTP instead of HTTPS.
- Backend CORS does not allow your production domain.
- Cookie settings are blocked by browser rules.

Fix:

- Use `https://your-domain.com`.
- Set `CLIENT_URL=https://your-domain.com`.
- Restart backend.

```bash
pm2 restart safarsync-backend
```

### Backend cannot connect to MongoDB

Likely causes:

- Wrong `MONGO_DB_URI`.
- Password has special characters that were not URL-encoded.
- MongoDB Atlas network access does not allow your GCP VM IP.

Fix:

- Check MongoDB Atlas `Network Access`.
- Add your VM's Static External IP.
- Check backend logs.

### AI service returns errors

Likely causes:

- Missing `NVIDIA_API_KEY`.
- Missing `SERPAPI_KEY`.
- NVIDIA API Catalog quota or rate limit exceeded.
- SerpAPI quota exceeded.
- SerpAPI could not find flights/hotels for the exact request.

Check:

```bash
sudo journalctl -u safarsync-ai -f
```

### Nginx shows 502 Bad Gateway

502 means Nginx is running, but the service behind it is not reachable.

Check:

```bash
pm2 status
sudo systemctl status safarsync-ai
curl http://127.0.0.1:3000/
curl http://127.0.0.1:5000/
curl http://127.0.0.1:8000/
```

### Next.js build fails

Likely causes:

- Not enough memory.
- Dependency issue.
- Code lint/build error.

Fix:

- Use `e2-medium`.
- Re-run `npm ci`.
- Read the exact build error.

## 23. Updating The App Later

When you change code and push to GitHub, SSH into your VM and run:

```bash
cd ~/SafarSync
git pull
```

If backend changed:

```bash
cd ~/SafarSync/backend
npm ci
pm2 restart safarsync-backend
```

If frontend changed:

```bash
cd ~/SafarSync/frontend
npm ci
npm run build
pm2 restart safarsync-frontend
```

If AI service changed:

```bash
cd ~/SafarSync/ai-service
source venv/bin/activate
pip install -r requirements.txt
sudo systemctl restart safarsync-ai
```

## 24. How To Stop Costs

If you are done testing:

1. Compute Engine console.
2. Select the instance.
3. Click `Stop`.

Stopping reduces compute cost, but storage and the Static IP can still have small costs if they are reserved.

If you want to delete everything:

1. Delete the VM instance.
2. Release the Static External IP address.
3. Delete the GCP Project entirely from the settings (this guarantees no more charges).
4. Pause/delete MongoDB Atlas cluster if needed.

## 25. After First Deployment: Better Production Architecture

Once the simple VM deployment works, you can improve it using native GCP serverless tools:

| Area | Beginner setup | Later production setup |
| --- | --- | --- |
| Frontend | Next.js on VM | Firebase Hosting or Cloud Run |
| Backend | PM2 on VM | Cloud Run |
| AI service | systemd on VM | Cloud Run |
| Secrets | `.env` files | Secret Manager |
| Logs | PM2 + journalctl | Cloud Logging |
| Agent tracing | Optional LangSmith | LangSmith with alerts/evals |
| Scaling | Resize VM | Separate services and autoscaling in Cloud Run |
| AI memory | In-memory LangGraph checkpoint | Persistent checkpoint store |

Do this later. First get the simple version live and working.

## 26. Final Checklist

Deployment is complete when:

- `https://your-domain.com` opens the frontend.
- Signup works.
- Login works.
- JWT cookie is set.
- Dashboard loads.
- `/api` requests reach Express.
- Express connects to MongoDB Atlas.
- Express can call `http://127.0.0.1:8000`.
- AI service can call NVIDIA Nemotron.
- AI service can call SerpAPI.
- A complete trip can be generated and saved.
- Refreshing the trip page still shows the saved plan.
- PM2 apps restart after reboot.
- `safarsync-ai` systemd service restarts after reboot.
- HTTPS certificate works.
- GCP budget alert is active.
