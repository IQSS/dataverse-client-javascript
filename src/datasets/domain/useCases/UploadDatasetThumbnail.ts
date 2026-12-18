import { UseCase } from '../../../core/domain/useCases/UseCase'
import { IDatasetsRepository } from '../repositories/IDatasetsRepository'

export class UploadDatasetThumbnail implements UseCase<void> {
  private datasetsRepository: IDatasetsRepository

  constructor(datasetsRepository: IDatasetsRepository) {
    this.datasetsRepository = datasetsRepository
  }

  /**
   * Uploads a custom dataset thumbnail image.
   *
   * @param {number | string} datasetId - The numeric or persistent dataset identifier.
   */
  async execute(datasetId: number | string, file: Blob): Promise<void> {
    return this.datasetsRepository.uploadDatasetThumbnail(datasetId, file)
  }
}
