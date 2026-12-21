import { UseCase } from '../../../core/domain/useCases/UseCase'
import { IDatasetsRepository } from '../repositories/IDatasetsRepository'

export class GetDatasetThumbnail implements UseCase<Blob | undefined> {
  private datasetsRepository: IDatasetsRepository

  constructor(datasetsRepository: IDatasetsRepository) {
    this.datasetsRepository = datasetsRepository
  }

  /**
   * Returns the authenticated thumbnail image, or undefined when unavailable.
   *
   * @param {number | string} datasetId - The numeric or persistent dataset identifier.
   */
  async execute(datasetId: number | string): Promise<Blob | undefined> {
    return await this.datasetsRepository.getDatasetThumbnail(datasetId)
  }
}
