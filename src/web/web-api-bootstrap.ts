import { AIR_CONDITIONER_CHANNELS, type AirConditionerControl } from '../shared/air-conditioner'
import { AIR_CONDITIONER_PRESET_CHANNELS } from '../shared/air-conditioner-presets'
import { AUTH_CHANNELS, type PasswordCredentials, type SmsCodeCredentials } from '../shared/auth'
import { DEVICES_CHANNELS } from '../shared/devices'
import type { PreloadApi } from '../shared/preload-api'

interface RpcSuccess<T> {
  readonly ok: true
  readonly result: T
}

interface RpcFailure {
  readonly ok: false
  readonly error?: string
}

async function invokeRpc<T>(channel: string, ...args: unknown[]): Promise<T> {
  const response = await fetch('/api/rpc', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, args })
  })

  if (response.status === 401) {
    // cf-auth OTP session expired -> reload page so Nginx redirects to /_jau/ login cleanly
    window.location.reload()
    throw new Error('Authentication required')
  }

  if (!response.ok) {
    throw new Error(`RPC HTTP ${String(response.status)}`)
  }

  const payload = (await response.json()) as RpcSuccess<T> | RpcFailure
  if (!payload.ok) {
    throw new Error(payload.error || `RPC error on ${channel}`)
  }
  return payload.result
}

export function installWebApi(): void {
  const w = window as Window & {
    api?: PreloadApi
    __MIDEA_WEB_RUNTIME__?: boolean
  }

  w.__MIDEA_WEB_RUNTIME__ = true

  if (w.api !== undefined) {
    return
  }

  const webApi: PreloadApi = {
    windowControls: {
      minimize: () => {},
      toggleMaximize: () => {},
      close: () => {},
      isMaximized: () => Promise.resolve(false),
      onMaximizedChange: () => () => {}
    },
    auth: {
      loginWithPassword: (credentials: PasswordCredentials) =>
        invokeRpc(AUTH_CHANNELS.LOGIN_WITH_PASSWORD, credentials),
      sendSmsCode: (mobile: string) => invokeRpc(AUTH_CHANNELS.SEND_SMS_CODE, mobile),
      loginWithSmsCode: (credentials: SmsCodeCredentials) =>
        invokeRpc(AUTH_CHANNELS.LOGIN_WITH_SMS_CODE, credentials),
      isLoggedIn: () => invokeRpc(AUTH_CHANNELS.IS_LOGGED_IN),
      logout: () => invokeRpc(AUTH_CHANNELS.LOGOUT)
    },
    devices: {
      listAirConditioners: () => invokeRpc(DEVICES_CHANNELS.LIST_AIR_CONDITIONERS)
    },
    airConditioner: {
      getStatus: (applianceCode: string) =>
        invokeRpc(AIR_CONDITIONER_CHANNELS.GET_STATUS, applianceCode),
      control: (applianceCode: string, control: AirConditionerControl) =>
        invokeRpc(AIR_CONDITIONER_CHANNELS.CONTROL, applianceCode, control)
    },
    airConditionerPresets: {
      list: (applianceCode: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.LIST, applianceCode),
      saveCurrent: (applianceCode: string, name: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.SAVE_CURRENT, applianceCode, name),
      rename: (applianceCode: string, presetId: string, name: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.RENAME, applianceCode, presetId, name),
      overwrite: (applianceCode: string, presetId: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.OVERWRITE, applianceCode, presetId),
      remove: (applianceCode: string, presetId: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.REMOVE, applianceCode, presetId),
      apply: (applianceCode: string, presetId: string) =>
        invokeRpc(AIR_CONDITIONER_PRESET_CHANNELS.APPLY, applianceCode, presetId)
    }
  }

  w.api = webApi

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // best-effort PWA service worker registration
      })
    })
  }
}
