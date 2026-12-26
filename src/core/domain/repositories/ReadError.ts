import { RepositoryError } from './RepositoryError'

export class ReadError extends RepositoryError {
  constructor(reason?: string, statusCode?: number) {
    super('There was an error when reading the resource.', reason, statusCode)
  }
}
