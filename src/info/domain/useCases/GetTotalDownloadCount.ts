import { UseCase } from '../../../core/domain/useCases/UseCase'
import { IDataverseInfoRepository } from '../repositories/IDataverseInfoRepository'

export class GetTotalDownloadCount implements UseCase<number> {
  private readonly dataverseInfoRepository: IDataverseInfoRepository

  constructor(dataverseInfoRepository: IDataverseInfoRepository) {
    this.dataverseInfoRepository = dataverseInfoRepository
  }

  /**
   * Returns the cached download count for the installation or a published collection subtree.
   * Recent downloads may take time to appear.
   *
   * @param collectionAlias Alias of a published collection. For an unpublished collection,
   * Dataverse ignores the alias and returns the installation total.
   */
  async execute(collectionAlias?: string): Promise<number> {
    return this.dataverseInfoRepository.getTotalDownloadCount(collectionAlias)
  }
}
