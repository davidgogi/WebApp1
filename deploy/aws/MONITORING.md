# Finding problems in production

## What exists

| Piece | What it does |
|---|---|
| Request ID | nginx gives every API call a random ID and passes it to the backend. Both write it in their logs, and it goes back to the browser in the `X-Request-Id` header. |
| Code for the user | An unexpected error shows "Something went wrong on our side. Code: a1f3c2d4": the first 8 characters of the request ID. |
| Backend log | One JSON line per request: method, path, status, ms, user, company, and the reason for every refusal (4xx). Unexpected errors add a line with the stack trace. |
| Browser errors | JavaScript errors of logged-in users are sent to `POST /client-errors` and logged with the context `Browser`. |
| nginx log | One JSON line per API call or failed request, including those that never reached the backend. |
| Health | `/health/live` = the backend runs. `/health/ready` and `/health` = the database also answers, within 2 seconds. |
| Alloy | Reads all container logs and sends them to Loki, where Grafana searches them. |

Never logged: request bodies, passwords, tokens, query strings.

## Setup (once)

1. Check for free memory on the server with `free -h`. Alloy is limited to 256 MB; with less than about 300 MB "available", use a bigger instance first.
2. Create a free Grafana Cloud account, in an EU region. Usernames and error texts will be stored there.
3. In the Grafana Cloud portal, open your stack's **Loki** details. Note the URL and the user (a number), and create a token that may write logs (`logs:write`).
4. Deploy this version. Nothing is sent yet.
5. On the server, add to `/opt/webapp1/.env`:

   ```
   COMPOSE_PROFILES=monitoring
   LOKI_URL=https://<your loki host>/loki/api/v1/push
   LOKI_USER=<the number>
   LOKI_TOKEN=<the token>
   ```

6. Start it and look for errors:

   ```bash
   cd /opt/webapp1
   docker compose up -d
   docker compose logs --tail 30 alloy
   ```

7. In Grafana → Explore → your Loki data source, run `{app="webapp1"}`. Log lines should appear within a minute.

### Alerts

- **Errors:** an alert rule with the query below, condition "above 0", treating "no data" as normal, sent to your email.

  ```
  sum(count_over_time({app="webapp1", service="backend", level="error"}[5m]))
  ```

- **Site down:** an uptime check from outside the server on `https://webapp1.flightsguide.org/api/health`. If the whole server dies, it can't report that itself.

## Searches

```
{app="webapp1"} |= "a1f3c2d4"                                   everything about one request
{app="webapp1", service="backend", level="error"}              all errors
{app="webapp1", service="backend"} | json | user="admin.demo"  what one user did
{app="webapp1", service="backend"} | json | ms > 2000          slow requests
{app="webapp1", service="backend"} | json | context="Browser"  JavaScript errors
{app="webapp1", service="frontend"} | json | status >= 400     failures as nginx saw them
```

Without Grafana, on the server: `docker compose logs backend frontend | grep a1f3c2d4`

## Practice

Cause a problem, then act as the user: write down only what they would tell you. Find the cause from the logs before opening the answer. Run the commands in `/opt/webapp1`, when nobody needs the site.

### 1. "I can't upload our contract"

Upload a PDF of 7 to 9 MB to a counterparty's Files. The page says up to 10 MB is fine. It works on localhost.

<details><summary>Answer</summary>

This is a real bug. nginx logs a 413 for `/api/counterparties/.../documents` with an empty `upstreamStatus`, and the backend has no line for that request: it never arrived. nginx allows 6 MB (`client_max_body_size 6m` in `frontend/nginx/default.conf.template`), the app 10 MB. Localhost has no nginx, so it works there.

Fix: raise the nginx limit to a little above 10 MB.
</details>

### 2. "Projects stopped working"

```bash
docker compose exec db psql -U postgres -d webapp1 -c 'ALTER TABLE projects RENAME COLUMN location TO location_broken'
```

Undo:

```bash
docker compose exec db psql -U postgres -d webapp1 -c 'ALTER TABLE projects RENAME COLUMN location_broken TO location'
```

<details><summary>Answer</summary>

The code on the screen finds a `QueryFailedError` about a missing column, `errorCode` 42703, with a stack trace pointing at the projects service. In real life: a migration and the code don't match. `/health` stays ok the whole time.
</details>

### 3. "Nothing works"

```bash
docker compose stop db
docker compose start db   # undo
```

<details><summary>Answer</summary>

Every request that needs data fails with a connection error. `/api/health` gives 503 but `/api/health/live` gives 200: the backend is fine, the database is not.
</details>

### 4. "The projects page loads forever"

```bash
docker compose exec db psql -U postgres -d webapp1 -c 'BEGIN; LOCK TABLE projects IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(90); COMMIT;'
```

It undoes itself after 90 seconds. Open the projects page meanwhile. Wait on one tab, and close another while it loads.

<details><summary>Answer</summary>

There is no error. The `ms > 2000` search finds the request: 200 with a huge `ms` for the tab that waited, 499 (the user gave up) for the closed one. During the lock, this shows who is waiting and who blocks them:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, state, query FROM pg_stat_activity WHERE datname = 'webapp1';
```
</details>

### 5. "The site opens, but I can't log in"

```bash
docker compose stop backend
docker compose start backend   # undo
```

If it still fails after the undo, run `docker compose restart frontend`: nginx remembers the backend's old address.

<details><summary>Answer</summary>

nginx logs 502, and the backend has no lines at all. No lines from the backend is itself the clue.
</details>

### 6. "I click and nothing happens"

Logged in, run this in the browser console:

```js
setTimeout(() => { throw new Error('Practice error') })
```

<details><summary>Answer</summary>

No request failed, so there is no code and no 4xx / 5xx. The `context="Browser"` search shows the error with the user and the page.
</details>

### 7. "I was working and suddenly got logged out"

As the superuser, untick the Projects module for a company while one of its Projects managers is logged in. Tick it again afterwards.

<details><summary>Answer</summary>

The log shows a 401 for that person, and the next login attempt has the real reason in `reason`. Nothing is broken: somebody changed something. The audit log says who and when.
</details>

### 8. "I saved it but it's gone"

In the browser's developer tools, set the network to Offline, then try to save something.

<details><summary>Answer</summary>

Neither nginx nor the backend has a line at that time. The request never reached the server, so the problem is the user's connection.
</details>
