import { GetDatasetThumbnailCandidates } from '../../../src/datasets/domain/useCases/GetDatasetThumbnailCandidates'
import { IDatasetsRepository } from '../../../src/datasets/domain/repositories/IDatasetsRepository'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'
import { DatasetThumbnailCandidate } from '../../../src/datasets/domain/models/DatasetThumbnailCandidate'

describe('GetDatasetThumbnailCandidates.execute', () => {
  test.each([1, 'doi:10.77777/FK2/AAAAAA'])(
    'returns file and custom candidates for %s',
    async (datasetId) => {
      const candidates: DatasetThumbnailCandidate[] = [
        { base64Image: 'aW1hZ2UtZmlsZQ==', dataFileId: 12 },
        { base64Image: 'Y3VzdG9tLWltYWdl' }
      ]
      const repository = {} as IDatasetsRepository
      repository.getDatasetThumbnailCandidates = jest.fn().mockResolvedValue(candidates)

      const actual = await new GetDatasetThumbnailCandidates(repository).execute(datasetId)

      expect(actual).toEqual(candidates)
      expect(actual[0].dataFileId).toBe(12)
      expect(actual[1].dataFileId).toBeUndefined()
      expect(repository.getDatasetThumbnailCandidates).toHaveBeenCalledWith(datasetId)
    }
  )

  test('returns an empty list when no candidates are available', async () => {
    const repository = {} as IDatasetsRepository
    repository.getDatasetThumbnailCandidates = jest.fn().mockResolvedValue([])

    await expect(new GetDatasetThumbnailCandidates(repository).execute(1)).resolves.toEqual([])
  })

  test('preserves the read error and backend reason', async () => {
    const error = new ReadError('Not authorized to view this dataset')
    const repository = {} as IDatasetsRepository
    repository.getDatasetThumbnailCandidates = jest.fn().mockRejectedValue(error)

    const result = new GetDatasetThumbnailCandidates(repository).execute(1)

    await expect(result).rejects.toBe(error)
    await expect(result).rejects.toThrow('Not authorized to view this dataset')
  })
})
