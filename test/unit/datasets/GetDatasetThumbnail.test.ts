import { GetDatasetThumbnail } from '../../../src/datasets/domain/useCases/GetDatasetThumbnail'
import { IDatasetsRepository } from '../../../src/datasets/domain/repositories/IDatasetsRepository'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'

describe('GetDatasetThumbnail.execute', () => {
  test.each([1, 'doi:10.77777/FK2/AAAAAA'])(
    'returns the image Blob unchanged for %s',
    async (datasetId) => {
      const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
      const image = new Blob([bytes], { type: 'image/png' })
      const repository = {} as IDatasetsRepository
      repository.getDatasetThumbnail = jest.fn().mockResolvedValue(image)

      const actual = await new GetDatasetThumbnail(repository).execute(datasetId)

      expect(actual).toBe(image)
      expect(actual?.type).toBe('image/png')
      expect(new Uint8Array(await (actual as Blob).arrayBuffer())).toEqual(bytes)
      expect(repository.getDatasetThumbnail).toHaveBeenCalledWith(datasetId)
    }
  )

  test('returns undefined when the thumbnail is unavailable', async () => {
    const repository = {} as IDatasetsRepository
    repository.getDatasetThumbnail = jest.fn().mockResolvedValue(undefined)

    await expect(new GetDatasetThumbnail(repository).execute(1)).resolves.toBeUndefined()
  })

  test('preserves the read error and backend reason', async () => {
    const error = new ReadError('Not authorized to view this dataset')
    const repository = {} as IDatasetsRepository
    repository.getDatasetThumbnail = jest.fn().mockRejectedValue(error)

    const result = new GetDatasetThumbnail(repository).execute(1)

    await expect(result).rejects.toBe(error)
    await expect(result).rejects.toThrow('Not authorized to view this dataset')
  })
})
