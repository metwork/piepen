// The window with the password, the two-factor app and the devices that are signed in.
import { locale, t } from '../../shared/language.mjs'
import { passwordHint, passwordProblem } from '../../shared/password-rule.mjs'
import { api } from './api.mjs'
import { $, backLink, backToSettings, btn, date, esc, field, modal, notice } from './dom.mjs'
import { showLogin } from './screens.mjs'
import { appGuide, codeField } from './sign-in.mjs'

const deviceName = ({ device }) => esc(device || t('Unknown device'))
export async function manageAccess() {
  const { devices } = await api('devices')
  const when = (d) => (d ? date(d, { dateStyle: 'medium' }) : t('unknown'))
  const seen = (d) =>
    d
      ? new Date(d).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
      : t('unknown')
  modal(
    t('Sign-in & devices'),
    backToSettings() +
      '<div class="prefPart"><h3>' +
      t('Password') +
      '</h3><p>' +
      t('Changing it signs out all other devices.') +
      '</p>' +
      btn('setPassword', t('Change password')) +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Two-factor app') +
      '</h3><p>' +
      t(
        'Active. New phone or another app? Set it up again here; the previous code is no longer valid after that.',
      ) +
      '</p>' +
      btn('totpSetup', t('Set up another app')) +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Signed-in devices') +
      '</h3>' +
      devices
        .map((d, i) =>
          btn(
            'device-' + i,
            '<span>' +
              deviceName(d) +
              (d.current ? ' · ' + t('this device') : '') +
              '<small>' +
              t('Last active: {time}', { time: seen(d.seen) }) +
              ' · ' +
              (d.remember
                ? t('Signed in until {day}', { day: when(d.until) })
                : t('Signs out on {time}', { time: seen(d.until) })) +
              '</small></span><b>' +
              t('Sign out') +
              '</b>',
            'row acct',
          ),
        )
        .join('') +
      '</div>' +
      '<div class="prefPart"><h3>' +
      t('Lost a device?') +
      '</h3><p>' +
      t(
        'Sign it out above or end all sign-ins, including this one. If the two-factor app was only on that device, set up another one here.',
      ) +
      '</p>' +
      btn('lockAll', t('Sign out everywhere'), 'danger') +
      '</div>',
  )
  const back = backLink('access', t('Sign-in & devices'))
  $('[data-act=setPassword]').onclick = () =>
    modal(
      t('Change password'),
      back +
        field(
          t('Current password'),
          'current',
          '',
          'type="password" required autocomplete="current-password"',
        ) +
        field(
          t('New password'),
          'password',
          '',
          'type="password" required minlength="16" maxlength="400" autocomplete="new-password"',
        ) +
        field(
          t('Repeat new password'),
          'repeat',
          '',
          'type="password" required autocomplete="new-password"',
        ) +
        '<p>' +
        passwordHint() +
        ' ' +
        t(
          'A sentence of several words with a number and a punctuation mark is easy to remember and hard to guess.',
        ) +
        '</p>',
      async (f) => {
        const problem = passwordProblem(f.password)
        if (problem) throw Error(problem)
        if (f.password !== f.repeat) throw Error(t('The two passwords are different.'))
        await api('set-password', { current: f.current, password: f.password })
        await manageAccess()
        notice(t('Password changed · other devices signed out'))
      },
      t('Save'),
    )
  // A new app needs the password, so an unlocked device alone cannot take over the second factor.
  $('[data-act=totpSetup]').onclick = () =>
    modal(
      t('Set up another app'),
      back +
        '<p>' +
        t('Confirm with your password.') +
        '</p>' +
        field(
          t('Password'),
          'password',
          '',
          'type="password" required autocomplete="current-password"',
        ),
      async (f) => {
        const setup = await api('totp-setup', { password: f.password })
        modal(
          t('Set up another app'),
          back + appGuide(setup) + codeField(t('Code from the app')),
          async (g) => {
            await api('totp-enable', { code: g.code })
            await manageAccess()
            notice(t('New two-factor app active'))
          },
          t('Confirm'),
        )
      },
      t('Next'),
    )
  devices.forEach(
    (d, i) =>
      ($('[data-act=device-' + i + ']').onclick = () =>
        modal(
          t('Sign out this device?'),
          back +
            '<p>' +
            (d.current
              ? t('“{device}” is this device. You will be signed out at once.', {
                  device: deviceName(d),
                })
              : t('“{device}” will have to sign in again.', { device: deviceName(d) })) +
            '</p>',
          async () => {
            await api('remove-device', { id: d.id })
            if (d.current) return showLogin()
            await manageAccess()
            notice(t('Device signed out'))
          },
          t('Sign out'),
        )),
  )
}
