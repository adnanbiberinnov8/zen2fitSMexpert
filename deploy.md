# Railway Deployment Guide

Deploy the CDP Admin application to Railway.com.

---

## Prerequisites

- GitHub account connected to Railway
- Railway account (Hobby plan: $5/month minimum)
- MongoDB Atlas account (or use Railway's MongoDB)
- SendGrid API key
- ActiveCampaign API credentials (optional)

---

## Step 1: Prepare Your Repository

Ensure your `package.json` has the correct start script:

```json
{
  "scripts": {
    "start": "NODE_ENV=production tsx server/index.ts",
    "build": "vite build"
  }
}
```

---

## Step 2: Create Railway Project

1. Go to [railway.app](https://railway.app) and log in
2. Click **"New Project"** → **"Deploy from GitHub repo"**
3. Select your repository
4. Railway will auto-detect Node.js

---

## Step 3: Add MongoDB Database

**Option A: Railway MongoDB (Recommended)**

1. In your Railway project, click **"+ New"** → **"Database"** → **"MongoDB"**
2. Railway will provision MongoDB and create `MONGO_URL` variable
3. Copy the connection string to use as `MONGODB_URI`

**Option B: MongoDB Atlas**

1. Create a cluster at [mongodb.com/atlas](https://mongodb.com/atlas)
2. Get your connection string
3. Add as `MONGODB_URI` environment variable in Railway

---

## Step 4: Configure Environment Variables

In Railway dashboard → Select your service → **"Variables"** tab:

| Variable | Value | Required |
|----------|-------|----------|
| `NODE_ENV` | `production` | Yes |
| `MONGODB_URI` | Your MongoDB connection string | Yes |
| `SESSION_SECRET` | Random 32+ character string | Yes |
| `SENDGRID_API_KEY` | Your SendGrid API key | Yes |
| `ACTIVECAMPAIGN_API_KEY` | Your ActiveCampaign API key | Optional |
| `ACTIVECAMPAIGN_API_URL` | Your ActiveCampaign API URL | Optional |

**Generate a session secret:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Step 5: Configure Build Settings

In Railway → Service **"Settings"**:

| Setting | Value |
|---------|-------|
| Build Command | `npm run build` |
| Start Command | `npm start` |
| Watch Paths | Leave default |

---

## Step 6: Generate Public Domain

1. Go to **"Settings"** → **"Networking"**
2. Click **"Generate Domain"**
3. You'll get: `your-app-xyz.up.railway.app`

**For custom domain:**
1. Add your domain in Railway
2. Create CNAME record pointing to Railway domain
3. Railway auto-provisions SSL

---

## Step 7: Deploy

Railway auto-deploys on every push to `main`. To manually deploy:

```bash
# Install Railway CLI
npm i -g @railway/cli

# Login
railway login

# Link to project
railway link

# Deploy
railway up
```

---

## Post-Deployment Checklist

- [ ] Verify app loads at Railway URL
- [ ] Check MongoDB connection in logs
- [ ] Test SendGrid email sending
- [ ] Verify scheduled jobs are running
- [ ] Set up MongoDB backups (Atlas or Railway)
- [ ] Configure monitoring/alerts

---

## Monitoring

**View logs:**
- Railway dashboard → **"Deployments"** → Select deployment → View logs
- Or via CLI: `railway logs`

**Health check endpoint:**
```
GET /api/health
```

---

## Environment-Specific Notes

### MongoDB Indexes

After first deployment, indexes will be created automatically. Monitor the Jobs dashboard to ensure index creation completes.

### Scheduled Jobs

The following jobs run automatically:
- User generation (daily)
- Segment recalculation (daily)
- Workflow processing (every minute)
- Cart abandonment detection (every 5 seconds for batching)

### SendGrid Configuration

Ensure your SendGrid account has:
- Verified sender domain
- Dynamic templates created
- Unsubscribe groups configured

---

## Rollback

To rollback to a previous deployment:
1. Railway dashboard → **"Deployments"**
2. Find the working deployment
3. Click **"Rollback"**

---

## Cost Estimation

| Usage Level | Estimated Cost |
|-------------|----------------|
| Idle/Light | $5-10/month |
| Moderate | $15-25/month |
| Heavy | $30-50/month |

Railway charges for actual CPU/memory usage. MongoDB Atlas has a free tier (M0) for small datasets.

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| App crashes on start | Check logs for missing env vars |
| MongoDB connection failed | Verify `MONGODB_URI` is set correctly |
| SendGrid errors | Verify API key and sender domain |
| Build fails | Check Node.js version compatibility |
| Session issues | Ensure `SESSION_SECRET` is set |

---

## Support

- Railway Docs: https://docs.railway.com
- MongoDB Atlas Docs: https://docs.atlas.mongodb.com
- SendGrid Docs: https://docs.sendgrid.com
