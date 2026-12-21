import { DeleteDatasetThumbnail } from '../../../src/datasets/domain/useCases/DeleteDatasetThumbnail'
import { IDatasetsRepository } from '../../../src/datasets/domain/repositories/IDatasetsRepository'
import { WriteError } from '../../../src/core/domain/repositories/WriteError'

describe('DeleteDatasetThumbnail.execute', () => {
  test.each([1, 'doi:10.77777/FK2/AAAAAA'])(
    'resolves without a value on success for %s',
    async (datasetId) => {
      const repository = {} as IDatasetsRepository
      repository.deleteDatasetThumbnail = jest.fn().mockResolvedValue(undefined)

      const actual = await new DeleteDatasetThumbnail(repository).execute(datasetId)

      expect(actual).toBeUndefined()
      expect(repository.deleteDatasetThumbnail).toHaveBeenCalledWith(datasetId)
    }
  )

  test('preserves the write error and backend reason', async () => {
    const error = new WriteError('Not authorized to edit this dataset')
    const repository = {} as IDatasetsRepository
    repository.deleteDatasetThumbnail = jest.fn().mockRejectedValue(error)

    const result = new DeleteDatasetThumbnail(repository).execute(1)

    await expect(result).rejects.toBe(error)
    await expect(result).rejects.toThrow('Not authorized to edit this dataset')
  })
})
