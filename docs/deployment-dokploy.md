# Dokploy deployment

The Dokploy Compose stack runs the Next.js web app, NestJS API, and PostgreSQL. The database is only reachable on the private Compose network; Dokploy should expose the web and API services through HTTPS domains.

## 1. Prepare DNS and domains

Point two DNS records at the Contabo server's public IP:

- `attendance.example.com` for the web app
- `api.attendance.example.com` for the API

Replace these example hosts with domains you control. In Dokploy, attach the web domain to the `web` service on port `3000` and the API domain to the `api` service on port `4000`, with HTTPS enabled. Do not publish the PostgreSQL port.

## 2. Create the Compose application

Connect the repository in Dokploy and configure the Compose file as `docker-compose.dokploy.yml`. The build context must be the repository root because both Dockerfiles build from the pnpm monorepo.

Set these variables in the Dokploy application's environment:

| Variable | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | A new random hexadecimal password |
| `JWT_SECRET` | A separate random hexadecimal secret (at least 32 characters) |
| `SEED_PASSWORD` | A unique password of at least 12 characters for the demo accounts |
| `WEB_ORIGIN` | The exact HTTPS web origin, e.g. `https://attendance.example.com` |
| `NEXT_PUBLIC_API_BASE_URL` | The HTTPS API URL ending in `/api/v1`, e.g. `https://api.attendance.example.com/api/v1` |

Generate separate secrets with:

```sh
openssl rand -hex 32
```

Use the first generated value for `POSTGRES_PASSWORD`, another for `JWT_SECRET`, and a third for `SEED_PASSWORD`. Keep the values private. The hexadecimal database password is safe to interpolate into the internal PostgreSQL connection URL.

`NEXT_PUBLIC_API_BASE_URL` is a Docker build argument and is embedded in the web bundle. If it changes, redeploy/rebuild the web image.

## 3. Deploy and seed demo accounts

Deploy the Compose application. PostgreSQL has a persistent Docker volume. The API waits for PostgreSQL, applies Drizzle migrations on startup, and only then starts listening. Check the `api` service logs if the migration or startup health check fails.

After the API reports healthy, open a terminal for the **api service/container** in Dokploy and run the seed script by its absolute path. This works even if the terminal starts in `/` rather than the API working directory:

```sh
ls -l /workspace/apps/api/dist/src/database/seed.js
node /workspace/apps/api/dist/src/database/seed.js
```

If the `ls` command says the file does not exist, confirm the terminal is attached to the `api` service (not `web` or `db`). If it is the API service, redeploy/rebuild the API from the repository branch containing the current `apps/api/src/database/seed.ts` and `Dockerfile.api`, then retry. The API image build compiles the seed script into this path.

All seeded users use the `SEED_PASSWORD` value configured above. For the demo flow, use lecturer `lecturer1@gouni.edu.ng` and student `GO/00001/CSC`; that student is enrolled in CSC201. The seed includes a demo admin account as well, so use a non-guessable seed password and do not treat these shared demo accounts as production identities.

## Services and ports

- `web`: port `3000`, exposed via the Dokploy web domain.
- `api`: port `4000`, exposed via the Dokploy API domain.
- `db`: PostgreSQL 16, private to the Compose network, persisted in `attendance_data`.

The production Compose file intentionally does not mount local `.env` files or publish database ports. Configure secrets only in Dokploy. Back up the `attendance_data` volume before server maintenance or destructive redeploys.
