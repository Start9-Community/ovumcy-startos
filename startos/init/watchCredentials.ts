import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { storeJson } from '../fileModels/store.json'
import { setAdminPassword } from '../actions/setAdminPassword'

export const watchCredentials = sdk.setupOnInit(async (effects) => {
  const adminPassword = await storeJson
    .read((s) => s.adminPassword)
    .const(effects)

  if (!adminPassword) {
    // Important, not critical: a critical task holds the service stopped, and from Ovumcy 2.3.0 on
    // `users create` refuses until one start has armed the restore fence, so the pair would deadlock
    // a fresh install. Nothing is lost by letting it start first — registration is closed by
    // default, and upstream has no first-account exception to it, so an instance with no accounts
    // serves a sign-in page nobody can get past and a sign-up page that refuses.
    await sdk.action.createOwnTask(effects, setAdminPassword, 'important', {
      reason: i18n(
        'Start Ovumcy, then create the admin account before anyone can sign in. This generates its password and applies it to Ovumcy. Creating an account needs one completed start behind it, so this does nothing useful on a service that has never run.',
      ),
    })
  }
})
