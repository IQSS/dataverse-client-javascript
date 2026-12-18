import { UseCase } from '../../../core/domain/useCases/UseCase'
import { IDatasetsRepository } from '../repositories/IDatasetsRepository'

export class DeleteDatasetThumbnail implements UseCase<void> {
  private datasetsRepository: IDatasetsRepository

  constructor(datasetsRepository: IDatasetsRepository) {
    this.datasetsRepository = datasetsRepository
  }

  /**
   * Removes the dataset thumbnail.
   *
   * @param {number | string} datasetId - The numeric or persistent dataset identifier.
   */
  async execute(datasetId: number | string): Promise<void> {
    return this.datasetsRepository.deleteDatasetThumbnail(datasetId)
  }
}
