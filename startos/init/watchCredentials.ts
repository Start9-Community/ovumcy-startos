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
    // a fresh install. The action itself is stopped-only (`accountWriteStatuses`), so the order is
    // start, wait for the Web Interface, stop, run it, start again. Nothing is lost by letting it
    // start first — registration is closed by default, and upstream has no first-account exception
    // to it, so an instance with no accounts serves a sign-in page nobody can get past and a
    // sign-up page that refuses.
    await sdk.action.createOwnTask(effects, setAdminPassword, 'important', {
      reason: i18n(
        'Create the admin account before anyone can sign in: start Ovumcy, wait for the Web Interface to come up, stop it, then run this. It generates the password and applies it to Ovumcy. Creating an account needs one completed start behind it, and runs only while the service is stopped.',
      ),
    })
  }
})
