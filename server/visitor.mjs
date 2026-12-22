// Banks limit how often data may be fetched in the background, usually to four times a day.
// A fetch that a person asks for does not count, if the request describes that person's browser.
import { BlockList, isIP } from 'node:net'

const internal = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
])
  internal.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
])
  internal.addSubnet(network, prefix, 'ipv6')

const details = {
  'Psu-User-Agent': 'user-agent',
  'Psu-Accept': 'accept',
  'Psu-Accept-Language': 'accept-language',
  'Psu-Accept-Encoding': 'accept-encoding',
}

// The headers that tell Enable Banking who asked. Null without a public address, for example
// on localhost or when the proxy does not pass it on: then a fetch counts as background.
export function visitor({ headers }) {
  // Piepen has no HTTPS of its own, so visitors from the internet arrive through a proxy. It
  // appends the address it saw. Entries before that could come from anyone.
  const last = headers['x-forwarded-for']?.split(',').at(-1).trim() || ''
  const address = last.replace(/^::ffff:(?=\d+\.)/i, '')
  const version = isIP(address)
  if (!version || internal.check(address, 'ipv' + version) || !headers['user-agent']) return null
  const known = Object.entries(details).filter(([, name]) => headers[name])
  return {
    'Psu-Ip-Address': address,
    ...Object.fromEntries(known.map(([psu, name]) => [psu, headers[name]])),
  }
}
