// A rejected request that the user can fix. The server answers with its status and message. The
// message is in English and the browser translates it, so its values are sent beside it.
export class RequestError extends Error {
  constructor(message, status, values) {
    super(message)
    this.status = status
    this.values = values
  }
}
