// The bank of an account by its number. The codes are public, the accounts are invented.
import test from 'node:test'
import assert from 'node:assert/strict'
import { bankOf } from '../shared/bank-codes.mjs'

const iban = (code) => 'DE00' + code + '0000004711'

test('A German account number tells its bank', () => {
  const codes = {
    10011001: 'N26',
    12030000: 'DKB',
    50010517: 'ING',
    20041133: 'comdirect',
    50024024: 'C24',
    50033300: 'Santander',
    10010010: 'Postbank',
    43060967: 'GLS Bank',
    // One of a group with a name of its own, and the group.
    50050201: 'Frankfurter Sparkasse',
    20050550: 'Hamburger Sparkasse',
    76050101: 'Sparkasse',
    10040000: 'Commerzbank',
    12080000: 'Commerzbank',
    50070010: 'Deutsche Bank',
    10070024: 'Deutsche Bank',
    10090000: 'Volksbank Raiffeisenbank',
    50090500: 'Sparda-Bank',
    70090500: 'Sparda-Bank',
    70020270: 'HypoVereinsbank',
  }
  for (const [code, bank] of Object.entries(codes)) assert.equal(bankOf(iban(code)), bank, code)
})

test('Without a known bank there is no name', () => {
  // Another bank of the same group, another country, no number.
  for (const text of [iban('12300000'), 'AT00' + '5001051700000047', 'DE0050010517', '', undefined])
    assert.equal(bankOf(text), '', text)
})
