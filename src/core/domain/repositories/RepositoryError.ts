export abstract class RepositoryError extends Error {
  public readonly statusCode?: number

  constructor(message: string, reason?: string, statusCode?: number) {
    if (reason) {
      message += ` Reason was: ${reason}`
    }
    super(message)
    this.statusCode = statusCode
  }
}
