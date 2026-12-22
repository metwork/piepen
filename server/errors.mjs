// A rejected request that the user can fix. The server answers with its status and message,
// which is written in German like the rest of the interface.
export class RequestError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}
