export const DEFAULT_LANG = 'en_US'

const dict = {
  // actions/accounts.ts
  'Must be an email address, for example alex@example.com': 0,
  Account: 1,
  'Nothing was created. Start Ovumcy, wait for the Web Interface to come up, stop it, then run this again: the first start arms the calendar-feed restore fence, and until it does, there is nothing for account creation to prove itself against.': 2,
  // actions/createAccount.ts
  Email: 3,
  'The address this person signs in with. It is an identity, not a mailbox — this server sends no mail — so an address like alex@home.local is fine.': 4,
  Password: 5,
  'Generated for you. Give it to them over something private, and let them change it in the app afterwards.': 6,
  'Show Recovery Code': 7,
  'Also print the account recovery code, shown once. Recovery needs both this code and the current password; the code replaces a lost second factor, not a forgotten password.': 8,
  'Create Account': 9,
  'Add an account for another person. Their calendar, symptoms and notes are theirs alone — no other account on this server can see them.': 10,
  'Account Created': 11,
  'Give these to the person they belong to, then have them sign in at the Web Interface and change the password in Settings. They complete onboarding themselves; no cycle data passes through this form.': 12,
  'Command Output': 13,
  'What Ovumcy reported, including the recovery code if you asked for one.': 14,
  '(no output)': 15,
  // actions/deleteAccount.ts
  'The account to delete.': 16,
  'I understand this deletes their health data': 17,
  'The account and every cycle, symptom and note in it are removed. This cannot be undone except by restoring a backup.': 18,
  'Deleting an account destroys that person’s health record on this server.': 19,
  'Delete Account': 20,
  'Permanently remove one account and all of its health data from this server.': 21,
  'Nothing was deleted. Turn on the confirmation toggle if you really mean to remove this account and its health data.': 22,
  'Account Deleted': 23,
  'The account and its health data are gone.': 24,
  // actions/resetAccountPassword.ts
  'The account to reset.': 25,
  'New Password': 26,
  'Generated for you, or type one of your own.': 27,
  'Reset Account Password': 28,
  'Set a new password for one account when its password is forgotten or revoked. Every session for that account is signed out.': 29,
  'Password Reset': 30,
  'Give this to the person it belongs to. Ovumcy will require them to choose a new password as soon as they sign in, so this one is good for a single sign-in. Their cycle data is untouched.': 31,
  // actions/rotateAppSecret.ts
  'Rotate App Secret': 32,
  'Generate a new application secret. Only do this if you believe the old one was exposed.': 33,
  'Everything sealed with the old secret stops working at once: every account is signed out, every two-factor authenticator must be set up again, and every stored reminder webhook and calendar subscribe URL has to be re-created. Cycle data itself is unaffected. Accounts and passwords still work.': 34,
  'App Secret Rotated': 35,
  'The service restarts with the new secret. Everyone signs in again; two-factor authentication, reminder webhooks and calendar feeds have to be set up again in the app.': 36,
  // actions/runReminderPass.ts
  'Send Reminders Now': 37,
  'Run one reminder pass immediately, instead of waiting for the next scheduled one. Useful for checking that a webhook you just set up works.': 38,
  'Sends a reminder now to every account that has a webhook configured and is currently due one.': 39,
  'Reminder Pass Complete': 40,
  'Accounts with no webhook configured, or nothing due, are skipped — no output here does not mean something is broken.': 41,
  // actions/setAdminPassword.ts
  'Set Admin Password': 42,
  'Generate a new random password for the admin account and apply it to Ovumcy.': 43,
  'Replaces the stored admin password and signs that account out everywhere.': 44,
  'Admin Credentials': 45,
  'Sign in with this at the Web Interface. Ovumcy will immediately ask you to choose a new password — that is expected after a reset, so this one is good for a single sign-in. Nothing is emailed; this server sends no mail.': 46,
  'Sign in with these at the Web Interface. Nothing is emailed — this server sends no mail — so save the password somewhere you can find it, and save the recovery code the app offers you on first sign-in.': 47,
  'The admin account signs in with this address.': 48,
  // actions/settings.ts
  'Open Registration': 49,
  'Let people create their own account from the sign-in page, instead of you creating each one with Create Account.': 50,
  'Anyone who can reach your LAN address or your onion address will be able to create an account on this server.': 51,
  'Require A Secure Connection To Sign In': 52,
  'Sign-in works from the https LAN address, or from your onion address in Tor Browser. Turn this off only if you need to sign in over a plain http:// address.': 53,
  'With this off, the session cookie loses its Secure flag and can be sent over an unencrypted connection. Anyone able to watch that traffic on your network could take over a signed-in session.': 54,
  'Remember Me Days': 55,
  'How long “Remember me” keeps someone signed in on the device they ticked it on. The sign-in page names this number. The clock does not restart when they use the app, so raise it if someone opens Ovumcy less often than this and keeps being signed out.': 56,
  'A longer setting leaves a session cookie copied off someone’s device usable for longer. Changing a password, changing two-factor authentication or regenerating a recovery code still signs that account out everywhere at once.': 57,
  days: 58,
  'Reminder Passes': 59,
  'Lets Ovumcy check whether anyone is due a reminder and send it to the webhook they configured: once a day at the hour below, and once an hour for reminders set to a particular cycle day. It does nothing until someone sets a webhook URL in the app’s own Settings. StartOS has no cron, so leaving this off means webhook reminders never fire.': 60,
  'Reminder Hour': 61,
  'The local hour the daily pass runs at, in the time zone below. Reminders set to a particular cycle day go out at the time whoever set them picked, not this one.': 62,
  'hour of day': 63,
  'Time Zone': 64,
  'An IANA time zone such as Europe/London or America/New_York, for the reminder hour. Each person sets their own time zone for their calendar in the app.': 65,
  'Must be UTC or an IANA zone name such as Europe/London': 66,
  'Block Private Webhook Targets': 67,
  'Refuses to deliver reminders to private or internal addresses. Leave this off if the ntfy or Gotify you send to runs on this same server or your LAN — turning it on would block exactly that.': 68,
  'Audit Log': 69,
  'Writes a line per security-relevant action to the service log. The lines carry account ids and roles, so treat the log as being as sensitive as the database. For investigating something specific, not for everyday use.': 70,
  Settings: 71,
  'Registration, sign-in security, daily reminders and logging. Everything each person tracks is set inside the app, not here.': 72,
  // init/watchCredentials.ts
  'Create the admin account before anyone can sign in: start Ovumcy, wait for the Web Interface to come up, stop it, then run this. It generates the password and applies it to Ovumcy. Creating an account needs one completed start behind it, and runs only while the service is stopped.': 73,
  // interfaces.ts
  'Web Interface': 74,
  'The Ovumcy calendar and settings. Everyone with an account on this server signs in here.': 75,
  // main.ts
  'The web interface is ready': 76,
  'The web interface is not ready': 77,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
