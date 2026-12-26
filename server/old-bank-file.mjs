// The encrypted file that held the bank connections before there was a database.
import { createDecipheriv } from 'node:crypto'
import { readFile } from 'node:fs/promises'

export async function readOldBankFile(path, secret) {
  const bytes = await readFile(path)
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(secret, 'hex'), bytes.subarray(0, 12))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]))
}
