import { UploadDatasetThumbnail } from '../../../src/datasets/domain/useCases/UploadDatasetThumbnail'
import { IDatasetsRepository } from '../../../src/datasets/domain/repositories/IDatasetsRepository'
import { WriteError } from '../../../src/core/domain/repositories/WriteError'

describe('UploadDatasetThumbnail.execute', () => {
  test.each([1, 'doi:10.77777/FK2/AAAAAA'])(
    'resolves without a value on success for %s',
    async (datasetId) => {
      const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
      const image = new Blob([bytes], { type: 'image/png' })
      const repository = {} as IDatasetsRepository
      repository.uploadDatasetThumbnail = jest.fn().mockResolvedValue(undefined)

      const actual = await new UploadDatasetThumbnail(repository).execute(datasetId, image)

      expect(actual).toBeUndefined()
      expect(repository.uploadDatasetThumbnail).toHaveBeenCalledWith(datasetId, image)
      const uploaded = (repository.uploadDatasetThumbnail as jest.Mock).mock.calls[0][1] as Blob
      expect(uploaded).toBe(image)
      expect(uploaded.type).toBe('image/png')
      expect(new Uint8Array(await uploaded.arrayBuffer())).toEqual(bytes)
    }
  )

  test('preserves the write error and backend reason', async () => {
    const error = new WriteError('Not authorized to edit this dataset')
    const repository = {} as IDatasetsRepository
    repository.uploadDatasetThumbnail = jest.fn().mockRejectedValue(error)

    const result = new UploadDatasetThumbnail(repository).execute(
      1,
      new Blob(['image'], { type: 'image/png' })
    )

    await expect(result).rejects.toBe(error)
    await expect(result).rejects.toThrow('Not authorized to edit this dataset')
  })
})
