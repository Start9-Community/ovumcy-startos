<p align="center">
  <img src="icon.svg" alt="Ovumcy Logo" width="21%">
</p>

# Ovumcy on StartOS

> Everything not listed in this document should behave the same as upstream Ovumcy.
> If a feature, setting, or behavior is not mentioned here, the upstream
> documentation is accurate and fully applicable — see the Documentation section of
> `instructions.md` for links.

[Ovumcy](https://github.com/ovumcy/ovumcy-web) is a self-hosted period and menstrual cycle tracker: a calendar for period start and end days, flow intensity, symptoms and notes, with cycle-phase and prediction views. It is a Go binary serving server-rendered HTML over HTTP, with SQLite for storage, and it supports multiple accounts whose health data is isolated per account.

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

The image is built here, from the `Dockerfile` at the repo root: upstream's `/app/ovumcy` binary, copied byte for byte out of upstream's published image, onto an Alpine base. The upstream image cannot be used directly — it is built `FROM scratch`, and its layers contain `app/`, `etc/` and `usr/` and nothing else, with no shell and no `chown`. Both data paths need a `chown` on every start (below), so an image that cannot run one is unusable here whatever else it contains. The alpine base supplies that, the directories a container runtime expects, and the trust store.

The binary comes from an upstream **release, pinned by image-index digest** — the `Dockerfile` holds the tag and digest. Its account-creation and password-reset commands accept passwords on piped stdin, as StartOS actions require. `UPDATING.md` records the regression probe to run before changing the pin.

| What             | Detail                                                                        |
| ---------------- | ----------------------------------------------------------------------------- |
| Image source     | Built from `./Dockerfile`: upstream's binary, pinned by digest, on Alpine     |
| Architectures    | x86_64, aarch64 (see [Limitations](#limitations-and-differences) on ARM testing) |
| Entrypoint       | `/app/ovumcy` named explicitly; the image declares no ENTRYPOINT              |
| Process user     | `ovumcy` (uid 10001), as upstream ships                                       |

The service keeps upstream's unprivileged uid. StartOS mounts volumes root-owned on every start, so the two data paths are given to uid 10001 before anything writes them — by a `chown` oneshot ahead of the daemon in `startos/main.ts`, and by `runCli` before each CLI command, since an action can run before the service has ever started. An `idmap` on the mount would avoid the chown, but the host refuses it (`open_tree_attr IDMAP: Operation not permitted`).

Two subcontainers:

- **`ovumcy-sub`** — the long-running daemon. Attach to it to watch the server: `start-cli package attach ovumcy -n ovumcy-sub`.
- **`ovumcy-cli`** — created and torn down by each account-management action, which runs the upstream operator CLI (`/app/ovumcy users …`, `reset-password`, `notify`) against the same data volume. It is not running between actions.

## Volume and Data Layout

Three volumes, which is one more than this service looks like it needs; the third exists so that backups can leave it out.

| Volume    | Mounted at   | Holds                                                                  |
| --------- | ------------ | ---------------------------------------------------------------------- |
| `main`    | `/app/data`  | `ovumcy.db`, the SQLite database — all accounts and all health data    |
| `fence`   | `/app/fence` | `calendar-feed.fence`, the calendar-feed restore fence                 |
| `startos` | not mounted  | `store.json` — this package's own state, never visible to the app      |

The database is embedded SQLite. Upstream also supports Postgres; this package does not use it.

The fence is a small marker file deliberately excluded from backups. Ovumcy compares it against the database to detect a restore and prevent revoked access from returning. A missing or mismatched file beside a database that already carries a marker triggers revocation of feeds, sessions, local passwords and recovery codes, and stored webhook endpoints. An unreadable or unwritable fence refuses startup. See [Backups and Restore](#backups-and-restore) for recovery.

`store.json` is deliberately on a volume no subcontainer mounts: it holds the application secret and the admin password this package generates, and the application has no reason to be able to read either.

## File Models

One model, and it maps nothing upstream owns.

| Model        | File                     | Format | Seeded                                     | Rewritten by                        | Hand edits                               |
| ------------ | ------------------------ | ------ | ------------------------------------------ | ----------------------------------- | ---------------------------------------- |
| `store.json` | `startos` volume, `store.json` | JSON | Written in full on install by `startos/init/seedStore.ts` | The actions that change settings or credentials | Survive if valid; an invalid value is replaced by its schema default on the next write |

Ovumcy reads **no configuration file at all** — it is configured entirely by environment variables, which is why there is no model of an upstream config here and nothing on disk to correct by hand. `startos/utils.ts` turns `store.json` into that environment on every launch, so every value in it is re-asserted at each start; none of them is a value the user owns inside the container. A setting changed through an action restarts the daemon, which is how it takes effect.

The admin password is stored but is **not** part of the environment: it lives in Ovumcy's own database, applied through the upstream CLI. That is why rotating it does not restart the service, and why `startos/main.ts` reads a projection of the store that excludes it.

## Dependencies

None.

## Network Access and Interfaces

One interface, serving the whole application — calendar, per-account settings, and the calendar-feed endpoint.

| Interface | Type | Port | Protocol | Purpose                                                           |
| --------- | ---- | ---- | -------- | ----------------------------------------------------------------- |
| `ui`      | `ui` | 8080 | HTTP     | The web application: sign-in, calendar, per-account settings, `.ics` feeds |

StartOS terminates TLS and forwards plain HTTP, so the container always sees `http` regardless of how the browser reached it. The session cookie's `Secure` flag is therefore a package setting rather than something derived from the request — see `cookieSecure` in the store and **Require A Secure Connection To Sign In** in `settings`. The practical consequence is that sign-in works from any address the browser treats as secure — the https LAN address, an https address reaching a remote box over a VPN, or `.onion` in Tor Browser — and silently fails from a plain `http://` one until that setting is turned off.

The OS reverse proxy is trusted (`TRUST_PROXY_ENABLED=true`, `TRUSTED_PROXIES=10.0.3.1,fd00:3::1`), and it has to be or **no browser can sign in**. StartOS terminates TLS and forwards plain HTTP, so the app sees scheme `http` while the browser's `Origin` header says `https`; Fiber's CSRF middleware compares the two and refuses every unsafe request with `403` and `reason="invalid referer"` — which looks exactly like a rejected password on the sign-in form. Trusting the proxy lets the app read `X-Forwarded-Proto`, the origins match, and sign-in works.

This is safe because the OS proxy **strips** any client-supplied `X-Forwarded-*` header before inserting its own, so exactly one hop is ever present and it is the OS's. Ovumcy's startup `NOTE` that `c.IP()` returns a client-supplied leftmost `X-Forwarded-For` entry therefore does not apply here: that header only ever carries the one address the OS wrote. `10.0.3.1` is the host's fixed address on the LXC bridge — the source address of every proxied request — named exactly rather than as a `/24`, which would also trust every sibling service on the box.

A consequence worth having: `X-Forwarded-For` now carries each client's real address, so the per-IP limiters distinguish LAN clients instead of pooling them. Over Tor they still genuinely share one address (the box's own Tor daemon), which is why the login budget is still widened (see [Limitations and Differences](#limitations-and-differences)).

## Installation and First-Run Flow

Install generates the application secret into `store.json`, then: **start the service, wait for the Web Interface, stop it, run Set Admin Password, and start it again.**

Upstream's own first-run path lets whoever reaches the address first create an account, so this package closes registration by default and creates the admin account itself. The install-time watcher raises a task; **Set Admin Password** generates a password, applies it through the upstream CLI (`users create`, or `reset-password` if that account already exists), stores it and returns it.

That start has to come first, and it is upstream's doing rather than a choice here. Creating an account advances the calendar-feed restore fence, so `users create` refuses until a completed start has armed both halves of it (see [Actions](#actions)). The task is therefore **important** rather than critical — a critical task holds the service stopped, which against that refusal would deadlock the install with each side waiting for the other. The stop after it is this package's: the account actions are stopped-only, for the reason under [Actions](#actions).

Starting with no accounts yet costs nothing. Registration is closed, and upstream has no first-account exception to it: an instance with no accounts serves a sign-in page nobody can get past and a sign-up page that refuses with `403` and renders no form. What the window does not protect against is a **Settings** run that opens registration before the admin exists.

The credential the action returns is shown once per run.

## Actions

Seven actions. The four account actions sit in an **Account** group; each spins up a throwaway subcontainer and runs the upstream operator CLI against the live database — passwords reach it on stdin, never in argv or the environment. Every action manages something Ovumcy's web UI cannot: the app has no admin role, so one account can never create, reset or delete another, and the server-wide switches are environment variables. The four account actions run only with the service **stopped**; the other three run either way. Before the server has initialized the fence — on a fresh install, and after restoring a backup — start it once and wait for readiness, or account creation, password resets, account deletion and reminder delivery all refuse.

**Why the account actions are stopped-only.** `users create`, `reset-password` and `users delete` each advance the restore fence: the new token goes into the fence file first, then into the database marker inside the account write's own transaction. The lock that keeps those two steps of one advance together lives in a single process, and upstream deliberately shares none between the CLI and a running server. So beside a running daemon, the CLI can write file token A, the daemon can write and commit token B for an owner's sign-out, password change or feed change, and the CLI can then commit marker A. Both succeed; the next start reads file B against marker A as a restore and revokes every local password, recovery code, session, webhook endpoint and feed. SQLite serializing the two transactions does not prevent it, because the file writes come before them. `accountWriteStatuses` in `startos/actions/accounts.ts` is the one place that sets this. `notify` only reads the fence, so **Run Reminder Pass** keeps running beside the daemon.

| Action                   | When to run it                                                                    | What it changes                                              | Cost / repeat safety                                                                      |
| ------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `set-admin-password`     | First install, or to rotate the admin credential                                  | The admin row in the database, and `adminPassword` in the store | Seconds. Safe to repeat — each run replaces the password and signs that account out. On a rotation the returned password is good for **one** sign-in: upstream then requires a new one (see below) |
| `create-account`         | Adding another person to the server                                               | Inserts an account in the database                           | Seconds. **Not** idempotent: a second run for the same address fails, by upstream design   |
| `reset-account-password` | The password is forgotten or was revoked by a restore                      | That account's password hash and session version; the store too if the address is the admin's | Seconds. Safe to repeat. Signs that account out everywhere. Its account list is read from the database each time the form opens |
| `delete-account`         | Removing someone who has not deleted their own account in the app                 | Deletes the account and all of its data                       | Seconds. **Destructive and irreversible**. Same account list as above                       |
| `settings`               | Opening registration, allowing plain-HTTP sign-in, how long a remembered sign-in lasts, the reminder schedule, the webhook guard, audit logging | The corresponding keys in the store           | Seconds, restarts the daemon. Idempotent. Turning off the secure-connection requirement weakens session security |
| `run-reminder-pass`      | Checking that a newly configured webhook actually delivers                         | Nothing stored; sends outbound webhook requests               | Seconds. Safe to repeat, but each run really does notify everyone currently due              |
| `rotate-app-secret`      | The application secret is believed to have leaked                                 | `secretKey` in the store                                      | Seconds, restarts the daemon. Safe to repeat and **costly**: every session, TOTP enrolment, stored webhook URL and feed URL is invalidated |

No action is hidden; all seven are user-facing.

**A CLI-set password is single-use; a CLI-created account's is not.** Upstream distinguishes the two, and so do the actions' result messages. After `reset-password` — which is what `set-admin-password` runs once the admin account exists, and all of `reset-account-password` — the next sign-in is redirected straight to a forced password change, so the value the action returned stops working after it. After `users create` the account signs in and goes to onboarding with the password it was given. The practical consequence: the store's `adminPassword` goes stale the moment a rotated admin signs in and chooses their own, and that is upstream behavior, not drift.

Completing that forced password change issues and displays a new recovery code. A recovery code works with the current password to replace a lost second factor; it cannot replace a forgotten password. Regenerating a recovery code revokes existing calendar-feed URLs, so any feed must be re-armed afterwards.

**Fence-dependent commands need a completed server start.** `users create`, `reset-password`, `users delete` and `notify` require the database and fence markers to agree. `users create` is one of them because an account created after a backup is dropped by the restore that follows, and its id handed out again, so the creation has to be recorded in the fence like a revocation — which is why a fresh install starts the service before **Set Admin Password** rather than after. After a restore, the server must first process the restored database and re-arm the fence; creation, password resets, deletion and reminder delivery refuse until it does.

Both account-creating actions translate the never-armed refusal — neither half of the fence holds a marker — and only that one: upstream's own remedy text names a compose volume and `CALENDAR_FEED_FENCE_PATH`, neither of which is something to fix here, since the manifest declares the volume and `startos/utils.ts` sets the path on every CLI run. Every other error carrying the `calendar-feed restore fence:` prefix passes through untouched, since each names its own cause: an unreadable fence, an unreadable database marker, halves that disagree, or an ordinary account-write failure, which upstream suffixes with a note that the fence halves still agree.

Four upstream CLI capabilities are deliberately not exposed as actions: `users set-email` (repair for a legacy-format address), `repair symptom-names` (a break-glass data repair for a migration that refuses to run), `webhook set` (each person sets their own webhook inside the app), and `link-oidc-identity` (OIDC is disabled).

## Tasks

One task, and it is what a fresh install asks for before anyone can sign in.

- **Set the admin password** — raised by `startos/init/watchCredentials.ts` whenever `store.json` has no `adminPassword`. Severity **important**: the prompt is shown, and the service still starts, which it has to — `users create` refuses until one completed start has armed the restore fence, so a critical task would hold the service stopped and never let that start happen (see [Installation and First-Run Flow](#installation-and-first-run-flow)). The action is stopped-only all the same, so the order is start, wait for readiness, stop, run it. Cleared by running `set-admin-password`, which writes that key. It can return: if the store is restored from a backup taken before the password was set, or the key is otherwise absent, the task comes back.

## Health Checks

One check, on the daemon itself.

- **Web Interface** — `checkPortListening` on 8080, with a 30-second grace period. Within the grace window a failure reads as "starting", which covers the first start of a fresh install: the binary applies database migrations before it listens, and on a new install it creates the database first.

A failure after that window means the process is up but not listening, or has exited — the service log is the next place to look. The most likely causes are a `store.json` with no `secretKey` (the daemon refuses to start and says so) and unwritable `/app/data` or `/app/fence` directories (the `chown` oneshot normally prevents this; startup reports a database or fence write failure if either remains unwritable).

## Backups and Restore

The strategy is whole-volume snapshots of `main` and `startos`, taken with the service stopped, so the SQLite file is quiescent while it is copied and no dump or checkpoint step is involved. Both volumes have to be in it: a database restored without the secret that sealed its sessions, TOTP secrets, webhook URLs and feed URLs would have none of those readable.

`fence` is excluded on purpose: restoring it beside the database would revive access revoked since the backup. When the first start detects a restored database, Ovumcy disarms every calendar feed, invalidates every session, revokes local passwords and recovery codes, and clears stored webhook endpoints. It logs the revocation counts. The restored cycle data remains intact.

After restoring:

1. Start the service and wait for **Web Interface** readiness. Password resets, account deletion and reminder delivery refuse until the server has reconciled the restored database with the fence.
2. Stop the service, run **Set Admin Password** for `admin@ovumcy.local` and **Reset Account Password** for each other account, then start it again. The old passwords and recovery codes no longer work; the restored `adminPassword` in `store.json` is stale too. Each person signs in with the replacement password, chooses their own when prompted, and saves the recovery code displayed when that password change completes.
3. Each person re-enters their webhook URL and generates any calendar subscribe URLs they still want from the app's Settings.

Losing or recreating the fence volume beside an existing database triggers the same recovery, even without a database restore.

## Limitations and Differences

1. **aarch64 is built but has not been run on ARM hardware.** Both halves of the image are genuinely multi-arch — the pinned upstream digest is an index carrying `linux/amd64` and `linux/arm64`, and so is the alpine base — so the ARM `.s9pk` contains upstream's own arm64 binary rather than an emulated x86 one. What is unverified is the running service: every on-box test has been on x86_64.
2. **The image is rebuilt here rather than used as published.** Upstream's `FROM scratch` image carries no `chown`, which both volumes need on every start, so this package copies the upstream binary — by digest, unmodified — onto an alpine base. The Cosign signature and SLSA provenance apply to the image the binary came from, not to the image this package ships; `UPDATING.md` keeps the digest check in the bump procedure. See [Image and Container Runtime](#image-and-container-runtime).
3. **The upstream binary is a release build, pinned by digest.** Earlier revisions of this package had to pin a main-branch commit, because no release at the time could reset a password without a controlling terminal and no StartOS action has one. Releases carry the non-interactive path now, so the pin is a tag — which `UPDATING.md`'s probe re-checks before every repin.
4. **Forgotten passwords require an operator reset.** The package configures no SMTP. A recovery code replaces a missing second factor only when the current password is known; a forgotten password requires `reset-account-password`.
5. **OIDC / SSO is disabled** (`OIDC_ENABLED=false`) and not exposed. It would need HTTPS to the container plus a redirect URL, and auto-provisioning would add a second route to account creation beside this package's actions.
6. **Postgres is not supported.** SQLite only, which is upstream's own recommended baseline for a single private deployment.
7. **The per-IP login and second-factor budgets are widened** from upstream's 8 attempts per 15 minutes to 40. Over Tor every client arrives through the box's own Tor daemon and genuinely shares one address, so the stock budget is spent by the whole household together and would lock everyone out at once. Upstream gives the TOTP challenge its own budget in `RATE_LIMIT_TOTP_CHALLENGE_*`, also 8 per 15 minutes, which inherits the same flaw, so it is widened to match. Both stay under upstream's ceiling of 100 and its cap of 30 requests per minute for these pairs. Nothing else is relaxed — the per-account logout budget and the deliberately tight calendar-feed budget keep upstream's defaults.
8. **HSTS is off** (`HSTS_ENABLED=false`), where upstream defaults it to whatever `COOKIE_SECURE` is. StartOS owns the edge, and pinning a `.local` or `.onion` host to HTTPS in visitors' browsers for a year is not this package's call.
9. **Sign-in over plain HTTP fails until a setting is changed.** `COOKIE_SECURE` is on by default; turning off **Require A Secure Connection To Sign In** in `settings` is the escape hatch.
10. **Registration is closed by default**, where upstream's default is open. **Open Registration** in `settings` reverses it.
11. **The built-in reminder scheduler is on by default**, where upstream ships it off. StartOS gives a user no cron, so leaving it off would make webhook reminders unreachable. It stays inert until someone configures a webhook URL in the app. It runs two passes: the daily one at `REMINDER_SCHEDULER_HOUR`, and an hourly one for cycle-day reminders, which go out at the hour each person picked for them.
12. **Four upstream CLI commands are not exposed** — `users set-email`, `repair symptom-names`, `webhook set`, and `link-oidc-identity` (moot while `OIDC_ENABLED=false`). See [Actions](#actions). `healthcheck` and `readycheck` are probes rather than operator commands; this package's health check watches the port instead (see [Health Checks](#health-checks)).

---

## Quick Reference for AI Consumers

```yaml
package_id: ovumcy
image: built from ./Dockerfile (upstream ghcr.io/ovumcy/ovumcy-web binary on Alpine)
process_user: ovumcy (uid 10001)
architectures: [x86_64, aarch64]
subcontainers: [ovumcy-sub, ovumcy-cli]
volumes:
  main: /app/data
  fence: /app/fence
  startos: not mounted
file_models:
  - store.json
startos_managed_env_vars:
  - SECRET_KEY
  - DB_DRIVER
  - DB_PATH
  - CALENDAR_FEED_FENCE_PATH
  - PORT
  - REGISTRATION_MODE
  - TZ
  - COOKIE_SECURE
  - HSTS_ENABLED
  - TRUST_PROXY_ENABLED
  - PROXY_HEADER
  - TRUSTED_PROXIES
  - RATE_LIMIT_LOGIN_MAX
  - RATE_LIMIT_LOGIN_WINDOW
  - RATE_LIMIT_TOTP_CHALLENGE_MAX
  - RATE_LIMIT_TOTP_CHALLENGE_WINDOW
  - REMEMBER_ME_TTL_DAYS
  - REMINDER_SCHEDULER_ENABLED
  - REMINDER_SCHEDULER_HOUR
  - AUDIT_LOG_ENABLED
  - WEBHOOK_BLOCK_PRIVATE_ADDRESSES
  - OIDC_ENABLED
dependencies: none
interfaces:
  ui: { type: ui, port: 8080 }
actions:
  - set-admin-password
  - create-account
  - reset-account-password
  - delete-account
  - settings
  - run-reminder-pass
  - rotate-app-secret
tasks:
  - { action: set-admin-password, severity: important }
health_checks:
  - ovumcy
```
