import { T } from '@start9labs/start-sdk'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { runCli } from '../utils'

export const emailPattern = {
  regex: '[^@\\s]+@[^@\\s]+\\.[^@\\s]+',
  description: i18n('Must be an email address, for example alex@example.com'),
}

export const passwordSpec = { charset: 'a-z,A-Z,0-9', len: 24 }

// `users list` prints a header row, then one row per account with the email in the second column.
export const listEmails = async (effects: T.Effects) =>
  (await runCli(effects, ['users', 'list']))
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/\s+/)[1])
    .filter((email): email is string => !!email?.includes('@'))

export const accountExists = async (effects: T.Effects, email: string) =>
  (await listEmails(effects)).some(
    (e) => e.toLowerCase() === email.toLowerCase(),
  )

export const accountSelect = (description: string) =>
  sdk.Value.dynamicSelect(async ({ effects }) => ({
    name: i18n('Account'),
    description,
    default: null,
    values: Object.fromEntries(
      (await listEmails(effects)).map((email) => [email, email]),
    ),
  }))

export const asStdin = (password: string) => `${password}\n`

// Every action that runs a fence-advancing CLI command (`users create`, `reset-password`, `users
// delete`) is stopped-only. An advance writes the fence file, then commits the database marker in
// the account write's transaction, and the mutex that keeps the two steps of one advance together
// lives in one process: the daemon's lock does not cover a CLI subcontainer, and upstream shares
// none with it on purpose (docs/self-hosted.md § Calendar Feed Restore Fence). Beside a running
// daemon, a CLI advance can write file token A, the daemon write and commit token B for an
// owner's sign-out or password change, and the CLI then commit marker A. Both succeed, and the
// next start reads file B against marker A as a restore: every local password, recovery code,
// session, webhook endpoint and feed is revoked. SQLite serializing the transactions does not
// help, because the file writes happen before them. `notify` only reads continuity, so Run
// Reminder Pass is not one of these.
export const accountWriteStatuses = 'only-stopped' as const

// The one refusal worth restating: no marker in either half, because Ovumcy has never finished a
// start. Every other fence error — the suffix upstream adds to an ordinary account-write failure,
// an unreadable fence, a database marker that cannot be read, halves that disagree — opens with
// the same `calendar-feed restore fence:` prefix, carries its own cause, and is passed through.
const neverArmedRefusal =
  /calendar-feed restore fence: neither CALENDAR_FEED_FENCE_PATH at \S+ nor the database holds a marker/

// From 2.3.0 on, creating an account advances the restore fence like a revocation does, so `users
// create` passes the same gate as `users delete` and `reset-password`: it refuses, writing nothing,
// until Ovumcy has completed one start and both halves of the fence hold the same token. The
// never-armed refusal's own remedy is written for compose — mount a volume, set
// CALENDAR_FEED_FENCE_PATH — and neither applies here, where the manifest declares the volume and
// `appEnv` sets the path, so it would send someone looking for a misconfiguration that cannot
// exist in this package.
export const createOwner = async (
  effects: T.Effects,
  args: string[],
  password: string,
) => {
  try {
    return await runCli(
      effects,
      ['users', 'create', ...args],
      asStdin(password),
    )
  } catch (e) {
    if (!neverArmedRefusal.test(String(e))) throw e
    throw new Error(
      i18n(
        'Nothing was created. Start Ovumcy, wait for the Web Interface to come up, stop it, then run this again: the first start arms the calendar-feed restore fence, and until it does, there is nothing for account creation to prove itself against.',
      ),
    )
  }
}
