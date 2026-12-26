// Asks the system for a port that nobody uses, so tests can run at the same time.
import { once } from 'node:events'
import { createServer } from 'node:net'

export async function freePort() {
  for (;;) {
    const probe = createServer().listen(0, '127.0.0.1')
    await once(probe, 'listening')
    const { port } = probe.address()
    probe.close()
    await once(probe, 'close')
    // Firefox refuses some of the lower ports.
    if (port > 10080) return port
  }
}
