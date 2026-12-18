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
| CloudWatch | Docker sends the backend, nginx and Caddy logs to the CloudWatch log group `webapp1`, one log stream each. The database log stays on the server (`docker compose logs db`), so the database can start without CloudWatch. |

Never logged: request bodies, passwords, tokens, query strings.

## Setup (once)

Keep this order. With CloudWatch switched on, Docker refuses to start a container if it can't reach the log group, so the permission comes first and step 4 proves it works.

1. **Log group.** AWS console, region Stockholm (eu-north-1) → CloudWatch → Log groups → Create log group. Name `webapp1`, retention 1 month. (The default, "Never expire", keeps and bills everything forever.)
2. **Permission.** IAM → Roles → `WebApp1` → Add permissions → Create inline policy → JSON. Use your account ID without dashes, and name the policy `write-logs`:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
         "Resource": "arn:aws:logs:eu-north-1:<account id>:log-group:webapp1:*"
       }
     ]
   }
   ```

3. **Deploy this version** (push, as usual). Logs still stay on the server.
4. **Test the permission** on the server, without touching the app:

   ```bash
   docker run --rm --log-driver awslogs --log-opt awslogs-region=eu-north-1 \
     --log-opt awslogs-group=webapp1 --log-opt awslogs-stream=test \
     postgres:16-alpine echo hello
   ```

   Continue only if it prints `hello` with no error, and the log group has a stream `test` with that line. After `AccessDeniedException`, wait a minute and try again, then check the policy.
5. **Switch it on.** Add this line to `/opt/webapp1/.env`:

   ```
   COMPOSE_FILE=docker-compose.yml:docker-compose.cloudwatch.yml
   ```

   Then start it. The site is down for a few seconds:

   ```bash
   cd /opt/webapp1
   docker compose up -d
   docker compose ps
   ```

6. Use the site a little. The log group should now have the streams `backend`, `frontend` and `caddy`.

**To switch it off:** delete the `COMPOSE_FILE` line and run `docker compose up -d`.

### Alerts

**Errors**

1. Log group `webapp1` → Metric filters → Create metric filter. Pattern `{ $.level = "error" }`, namespace `WebApp1`, metric name `Errors`, metric value `1`.
2. Select the filter → Create alarm. Statistic Sum, period 5 minutes, Greater/Equal 1, missing data treated as **good**.
3. Notification: create a new SNS topic with your email. AWS then emails you a confirmation link; until you click it, no alert arrives.

One failed request can count as two errors, because nginx and the backend both log it.

**Site down**

A dead server sends no logs, so the alarm above stays quiet. Something outside the server has to open `https://webapp1.flightsguide.org/api/health` regularly: a Route 53 health check (AWS, a paid extra) or a free uptime-checking website.

## Searches

CloudWatch → Logs Insights, log group `webapp1`. **Set the time range at the top right first**: the default is short, and a wrong range looks like "no logs". Logs take a few seconds to arrive.

Everything about one request:

```
fields @timestamp, @logStream, level, status, message, @message
| filter @message like "a1f3c2d4"
| sort @timestamp asc
```

For the searches below, replace the `filter` line and use `sort @timestamp desc`:

```
| filter @logStream = "backend" and level = "error"          all errors
| filter @logStream = "backend" and user = "admin.demo"      what one user did
| filter @logStream = "backend" and ms > 2000                slow requests
| filter @logStream = "backend" and context = "Browser"      JavaScript errors
| filter @logStream = "frontend" and status >= 400           failures as nginx saw them
```

The text on the right is an explanation, not part of the query.

Which pages fail most:

```
filter @logStream = "frontend" and status >= 400
| stats count(*) as failures by path, status
| sort failures desc
```

To watch logs arrive live, use CloudWatch → Live Tail. It is billed per minute after a free allowance, so close it when you're done.

On the server, `docker compose logs backend frontend | grep a1f3c2d4` still works.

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

There is no error. The slow requests search finds the request: 200 with a huge `ms` for the tab that waited, 499 (the user gave up) for the closed one. During the lock, this shows who is waiting and who blocks them:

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

No request failed, so there is no code and no 4xx / 5xx. The JavaScript errors search shows the error with the user and the page.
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
