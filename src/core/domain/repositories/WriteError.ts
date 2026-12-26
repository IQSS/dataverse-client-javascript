import { RepositoryError } from './RepositoryError'

export class WriteError extends RepositoryError {
  constructor(reason?: string, statusCode?: number) {
    super('There was an error when writing the resource.', reason, statusCode)
  }
}
