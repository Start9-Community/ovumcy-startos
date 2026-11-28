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

// Every operator-CLI refusal from the restore fence opens with this.
const fenceRefusal = /calendar-feed restore fence/i

// From 2.3.0 on, creating an account advances the restore fence like a revocation does, so `users
// create` passes the same gate as `users delete` and `reset-password`: it refuses, writing nothing,
// until Ovumcy has completed one start and both halves of the fence hold the same token. The
// refusal's own remedy is written for compose — mount a volume, set CALENDAR_FEED_FENCE_PATH —
// and neither applies here, where the manifest declares the volume and `appEnv` sets the path, so
// it would send someone looking for a misconfiguration that cannot exist in this package.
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
    if (!fenceRefusal.test(String(e))) throw e
    throw new Error(
      i18n(
        'Nothing was created. Start Ovumcy and wait for the Web Interface to come up, then run this again: the first start arms the calendar-feed restore fence, and until it does, there is nothing for account creation to prove itself against.',
      ),
    )
  }
}
