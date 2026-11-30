# Updating the upstream version

Upstream is the prebuilt image `ghcr.io/ovumcy/ovumcy-web`. Nothing is built from source and there is no submodule — but the image this package ships is built from the root `Dockerfile`, which copies upstream's `/app/ovumcy` binary, unmodified and pinned by digest, onto an alpine base.

## The password probe

No StartOS action has a controlling terminal, so every account action in this package depends on upstream reading the password as the first line of piped stdin. `v1.9.2` could not, which is why this package pinned a main-branch commit until `v2.2.1`. Treat that as a standing regression test rather than history: run it against each candidate image before repinning, because the check is behavioral and a changelog read will not catch it.

**Start the image once before either command.** Since 2.3.0 `users create` passes the restore-fence gate that `reset-password` and `users delete` already passed, and the gate refuses until a completed start has armed both halves of the fence. Run it on an unarmed fence and the refusal you get is the fence's, which says nothing about the stdin behavior this probe is for.

Arrays, not strings, for the repeated flags: zsh does not word-split an unquoted
`$vars` expansion, so a string of flags arrives as one argument and docker answers
`invalid mode: /app/fence`.

```bash
mkdir -p probe-data probe-fence
image=ghcr.io/ovumcy/ovumcy-web:<candidate>
opts=(
  -v "$PWD/probe-data:/app/data" -v "$PWD/probe-fence:/app/fence"
  -e SECRET_KEY=probe-probe-probe-probe-probe-probe-probe
  -e DB_DRIVER=sqlite -e DB_PATH=/app/data/ovumcy.db
  -e CALENDAR_FEED_FENCE_PATH=/app/fence/calendar-feed.fence
)

# 1. One completed start: creates and migrates the database, arms the fence.
#    The fence file is the thing to wait on, not the listening log — a first boot
#    writes `first-boot-pending:<token>` and only replaces it once it has finished,
#    and the gate reads a still-pending file as never armed.
docker run --rm -d --name ovumcy-probe "${opts[@]}" "$image"
until [ -s probe-fence/calendar-feed.fence ] &&
  ! grep -q '^first-boot-pending:' probe-fence/calendar-feed.fence; do sleep 1; done
docker stop ovumcy-probe

# 2. The two commands every account action depends on, password on piped stdin.
printf 'Throwaway-Pass-1!\n' | docker run --rm -i "${opts[@]}" "$image" \
  /app/ovumcy users create probe@example.com
printf 'Throwaway-Pass-2!\n' | docker run --rm -i "${opts[@]}" "$image" \
  /app/ovumcy reset-password probe@example.com
```

If either answers `secure password prompt requires an interactive terminal`, that release cannot carry this package — `set-admin-password`, `create-account` and `reset-account-password` all break. A `calendar-feed restore fence:` refusal instead means step 1 did not arm the fence; fix that and re-run rather than reading it as a stdin failure. Throw the probe directories away afterwards.

Since 2.0 the image also sets `CALENDAR_FEED_FENCE_REQUIRE_MOUNT=true`, so the probe needs its `/app/fence` bind mount; the digest-pinned stage in this package's `Dockerfile` copies only the binary and inherits none of upstream's `ENV`.

## Determining the upstream version

The pin lives in the root `Dockerfile`, as the `FROM … AS upstream` line — a release tag **and** the digest it resolved to. Both move together; `startos/manifest/index.ts` just says `dockerBuild: {}`.

The latest upstream release:

```bash
gh release view -R ovumcy/ovumcy-web --json tagName -q .tagName
```

Confirm that tag actually has a published image for the architectures this package declares before pinning it — a release can exist before its image does:

```bash
docker manifest inspect ghcr.io/ovumcy/ovumcy-web:<tag> | jq -r '.manifests[].platform.architecture'
```

**Releases lag the default branch.** Upstream commits heavily between tags, so the newest release can be months behind `main`. Track tags anyway: a tag is a point upstream chose to stand behind, and its migrations and docs match. Pinning a `sha-` commit build is a last resort for a defect that makes the package unusable — as the password probe once was — and it is carried only until a release contains the fix.

## Applying the bump

1. Read upstream's `CHANGELOG.md` and the release notes between the pinned tag and the new one. Three things in particular change what this package has to do:
   - **New or changed environment variables.** Ovumcy has no config file; everything is environment. A new variable this package does not pass is silently left at the application's own default, which may not be the choice this package made. `appEnv` in `startos/utils.ts` is the list to reconcile, and the table in `README.md` § File Models and the `startos_managed_env_vars` block document it.
   - **Operator CLI changes.** `startos/actions/` drives `users create`, `users list`, `users delete`, `reset-password` and `notify`. A changed flag, prompt order or stdin convention breaks an action quietly — `users create` and `reset-password` in particular read the password as the first line of piped stdin.
   - **A command newly placed behind the restore-fence gate.** The gate refuses until a completed start has armed the fence, so a command that joins it stops working before the service has ever run — which is a different package than the one you tested, because nothing in `allowedStatuses` stops an action running on a service that has never started — `any` and `only-stopped` both allow it. If the new command advances the fence rather than only checking it, its action also has to move to `accountWriteStatuses` (`only-stopped`), since the CLI shares no fence lock with a running daemon. `users create` joined in 2.3.0 and that alone reordered the first-run flow and dropped the install task from critical to important, since a critical task holds the service stopped. `grep -rn confirmOperatorFeedRevocation internal/cli/` against the candidate tag lists the gated commands; compare it against the previous tag rather than reading the changelog for it.
   - **Migrations that refuse to run, or downgrade caveats.** Upstream documents both in `docs/self-hosted.md`.
2. Update the `FROM … AS upstream` line in the root `Dockerfile` — tag and digest together. Read the digest off the registry rather than trusting the tag:

   ```bash
   docker buildx imagetools inspect ghcr.io/ovumcy/ovumcy-web:<tag> --format '{{.Manifest.Digest}}'
   ```
3. While a pin is a commit build, the version's base stays at the release it descends from.
4. Check the alpine base against upstream's own runtime. Upstream's `Dockerfile` names the series its release was built and tested on; this package's base is a floating tag in that series, so the binary meets the libc and trust store it expects.
5. Reconcile the i18n dictionaries if any user-facing string changed. `startos/i18n/dictionaries/default.ts` is keyed by index, so append rather than insert, and when the English text of an existing key changes, update that same index in every locale in `translations.ts`.

## Architecture

Pin the digest of the image **index**, not of one platform's manifest: a single-platform digest breaks the ARM build. `docker buildx imagetools inspect <ref>` shows which kind you have.
