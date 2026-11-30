# Pandey Doodh Bhandar

## Start the complete local app with Docker

Install and start Docker Desktop, then run this command from the repository folder:

```sh
docker compose up --build -d --wait
```

Open [http://localhost:8080](http://localhost:8080). The default local shopkeeper password is `local-shopkeeper-password`.
To test on live URL I submitted?? - use this pass - `PasswordIsSomethingRealInIndore` , I know thisnot to be shared but I have already capped my api keys.

The first build downloads the Node, PostgreSQL and Nginx base images and installs the locked npm dependencies. PostgreSQL data is stored in the `postgres_data` Docker volume and survives container restarts. The app creates its database schema automatically. The web app, database and voice relay stay on a private Docker network; only the proxy is published, bound to localhost. Compose automatically loads optional `.env.local` and `.env` files at runtime; secrets are not copied into the image.

### Enable spoken voice

Copy `.env.docker.example` to `.env`, set a unique shopkeeper password, replace the session secret and PostgreSQL password, and add the Sarvam and OpenAI API keys if they are not already in `.env.local`. Then run the same Compose command again. The app shell and manual ledger workflows start without provider keys, but voice interpretation and speech playback need both keys.

PowerShell:

```powershell
Copy-Item .env.docker.example .env
```

Use a URL-safe PostgreSQL password (letters, numbers, hyphens and underscores) because the Compose file builds the internal connection URL from it. Keep `.env` private; it is git-ignored.

### Useful commands

```sh
docker compose logs -f
docker compose ps
docker compose down
```

`docker compose down` preserves the database volume. To permanently delete local database data, use `docker compose down -v` only when you intend to erase it.

The default password and secrets are for a localhost-only development run. Change them before sharing the machine or exposing the service. Docker disables the Secure cookie flag only for this localhost HTTP stack; use HTTPS and set `SESSION_COOKIE_SECURE=true` for any externally reachable deployment. Use a managed secrets store and do not publish the database or WebSocket relay ports directly.
