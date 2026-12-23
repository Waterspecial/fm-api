# Deployment

One Docker image (`ghcr.io/waterspecial/fm-api:<commit>`) runs on Railway as two services. After CI passes on `main` it deploys to **staging**, then waits for approval to deploy the same image to **production**.

## First-time setup
1. **Railway:** create a project with `staging` and `production` environments. In each, add Postgres, Redis, and two services from a Docker image: `api` and `worker`.
2. **Image access:** make the GHCR package public, or give each service registry credentials (private registries need Railway's Pro plan).
3. **Variables** on both services, per environment:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL`, `REDIS_URL` | references to the Railway Postgres and Redis |
| `JWT_SECRET` | `openssl rand -base64 48`, different per environment |
| `CLIENT_IP_HEADER` | `x-real-ip` (API) |
| `CORS_ORIGINS` | the web app's address (API) |
| `ANTHROPIC_API_KEY` | optional (worker) |

`REDIS_URL` must start with `redis://`. If Railway's private network fails to resolve it, add `?family=0`.

4. Give the `api` service a public domain.
5. **GitHub:** create environments `staging` and `production`; on `production`, add yourself as a required reviewer. In each environment set the secret `RAILWAY_TOKEN` (a Railway project token for that environment) and the variables `RAILWAY_ENVIRONMENT_ID`, `RAILWAY_API_SERVICE_ID`, `RAILWAY_WORKER_SERVICE_ID`.
6. Set the repository variable `DEPLOY_ENABLED` to `true`.

Run **one** worker instance.

## Check after the first staging deploy
- `https://<domain>/health` answers 200.
- The worker's log shows `FPL sync:`. If FPL blocks Railway's addresses, it shows here and not locally.
- Six wrong logins for one email give 429, and a made-up `X-Real-IP` header doesn't get round the 20-per-minute IP limit.

## Migrations and rollback
`prisma migrate deploy` runs before the new API starts; if it fails, the deploy stops. To roll back, use Railway's redeploy on the previous deployment. Migrations are not reversed, so keep them compatible with the previous version. Never run the seed in production.

## Run the image locally
```bash
docker build -t fm-api .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=postgresql://fm:fm@host.docker.internal:5432/fm \
  -e REDIS_URL=redis://host.docker.internal:6380 \
  -e JWT_SECRET="$(openssl rand -base64 48)" fm-api
```
