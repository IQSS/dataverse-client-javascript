import { SetDatasetThumbnailFromFile } from '../../../src/datasets/domain/useCases/SetDatasetThumbnailFromFile'
import { IDatasetsRepository } from '../../../src/datasets/domain/repositories/IDatasetsRepository'
import { WriteError } from '../../../src/core/domain/repositories/WriteError'

describe('SetDatasetThumbnailFromFile.execute', () => {
  test.each([1, 'doi:10.77777/FK2/AAAAAA'])(
    'resolves without a value on success for %s',
    async (datasetId) => {
      const repository = {} as IDatasetsRepository
      repository.setDatasetThumbnailFromFile = jest.fn().mockResolvedValue(undefined)

      const actual = await new SetDatasetThumbnailFromFile(repository).execute(datasetId, 12)

      expect(actual).toBeUndefined()
      expect(repository.setDatasetThumbnailFromFile).toHaveBeenCalledWith(datasetId, 12)
    }
  )

  test('preserves the write error and backend reason', async () => {
    const error = new WriteError('Not authorized to edit this dataset')
    const repository = {} as IDatasetsRepository
    repository.setDatasetThumbnailFromFile = jest.fn().mockRejectedValue(error)

    const result = new SetDatasetThumbnailFromFile(repository).execute(1, 12)

    await expect(result).rejects.toBe(error)
    await expect(result).rejects.toThrow('Not authorized to edit this dataset')
  })
})
