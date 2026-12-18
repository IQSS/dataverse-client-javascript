import { UseCase } from '../../../core/domain/useCases/UseCase'
import { DatasetThumbnailCandidate } from '../models/DatasetThumbnailCandidate'
import { IDatasetsRepository } from '../repositories/IDatasetsRepository'

export class GetDatasetThumbnailCandidates implements UseCase<DatasetThumbnailCandidate[]> {
  private datasetsRepository: IDatasetsRepository

  constructor(datasetsRepository: IDatasetsRepository) {
    this.datasetsRepository = datasetsRepository
  }

  /**
   * Returns the available dataset thumbnail candidates.
   *
   * @param {number | string} datasetId - The numeric or persistent dataset identifier.
   */
  async execute(datasetId: number | string): Promise<DatasetThumbnailCandidate[]> {
    return await this.datasetsRepository.getDatasetThumbnailCandidates(datasetId)
  }
}
