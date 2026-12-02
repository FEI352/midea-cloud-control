import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Node.js Web 运行时的 Electron 兼容垫片:
 * 仅替换 app.getPath('userData'), safeStorage (AES-256-GCM) 与 ipcMain.handle,
 * 使上游 src/main/** 业务逻辑无需任何修改即可在服务端直接运行.
 */
const MAGIC = Buffer.from('MCC1', 'ascii')
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32
const SECRET_KEY_FILE = 'secret.key'

export type IpcHandler = (_event: unknown, ...args: unknown[]) => unknown

const handlers = new Map<string, IpcHandler>()
let cachedKey: Buffer | undefined

export function getDataDir(): string {
  const dir = process.env.MIDEA_DATA_DIR || '/var/lib/midea-web'
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  }
  return dir
}

function getEncryptionKey(): Buffer {
  if (cachedKey !== undefined) {
    return cachedKey
  }
  const keyPath = join(getDataDir(), SECRET_KEY_FILE)
  if (existsSync(keyPath)) {
    const raw = readFileSync(keyPath, 'utf8').trim()
    const key = Buffer.from(raw, 'hex')
    if (key.length === KEY_BYTES) {
      cachedKey = key
      return key
    }
  }
  const key = randomBytes(KEY_BYTES)
  writeFileSync(keyPath, key.toString('hex') + '\n', { mode: 0o600 })
  try {
    chmodSync(keyPath, 0o600)
  } catch {
    // ignore
  }
  cachedKey = key
  return key
}

export const app = {
  getPath(name: string): string {
    if (name === 'userData') {
      return getDataDir()
    }
    return getDataDir()
  },
  whenReady(): Promise<void> {
    return Promise.resolve()
  },
  on(): void {
    // no-op in web runtime
  },
  quit(): void {
    process.exit(0)
  }
}

export const safeStorage = {
  isEncryptionAvailable(): boolean {
    return true
  },
  encryptString(plainText: string): Buffer {
    const key = getEncryptionKey()
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv('aes-256-gcm', key, iv)
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
    const tag = cipher.getAuthTag()
    return Buffer.concat([MAGIC, iv, tag, encrypted])
  },
  decryptString(encrypted: Buffer): string {
    if (encrypted.length < MAGIC.length + IV_BYTES + TAG_BYTES) {
      throw new Error('safeStorage: 密文长度无效')
    }
    if (!encrypted.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new Error('safeStorage: 密文头标识不匹配')
    }
    const key = getEncryptionKey()
    const ivStart = MAGIC.length
    const tagStart = ivStart + IV_BYTES
    const dataStart = tagStart + TAG_BYTES
    const iv = encrypted.subarray(ivStart, tagStart)
    const tag = encrypted.subarray(tagStart, dataStart)
    const ciphertext = encrypted.subarray(dataStart)
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  }
}

export const ipcMain = {
  handle(channel: string, listener: IpcHandler): void {
    handlers.set(channel, listener)
  },
  on(): void {
    // no-op in web runtime
  }
}

export const shell = {
  openExternal(): Promise<void> {
    return Promise.resolve()
  }
}

export class BrowserWindow {
  static getAllWindows(): BrowserWindow[] {
    return []
  }
}

export function getRegisteredIpcHandlers(): ReadonlyMap<string, IpcHandler> {
  return handlers
}
