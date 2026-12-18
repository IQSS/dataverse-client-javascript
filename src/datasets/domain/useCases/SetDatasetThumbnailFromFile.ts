import { UseCase } from '../../../core/domain/useCases/UseCase'
import { IDatasetsRepository } from '../repositories/IDatasetsRepository'

export class SetDatasetThumbnailFromFile implements UseCase<void> {
  private datasetsRepository: IDatasetsRepository

  constructor(datasetsRepository: IDatasetsRepository) {
    this.datasetsRepository = datasetsRepository
  }

  /**
   * Selects a dataset file as the thumbnail.
   *
   * @param {number | string} datasetId - The numeric or persistent dataset identifier.
   */
  async execute(datasetId: number | string, fileId: number): Promise<void> {
    return this.datasetsRepository.setDatasetThumbnailFromFile(datasetId, fileId)
  }
}
