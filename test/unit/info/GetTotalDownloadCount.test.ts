import { GetTotalDownloadCount } from '../../../src/info/domain/useCases/GetTotalDownloadCount'
import { IDataverseInfoRepository } from '../../../src/info/domain/repositories/IDataverseInfoRepository'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'

describe('GetTotalDownloadCount', () => {
  test.each([undefined, 'archive'])('passes the alias %s to the repository', async (alias) => {
    const repository = {} as IDataverseInfoRepository
    repository.getTotalDownloadCount = jest.fn().mockResolvedValue(381)
    const sut = new GetTotalDownloadCount(repository)

    await expect(sut.execute(alias)).resolves.toBe(381)
    expect(repository.getTotalDownloadCount).toHaveBeenCalledWith(alias)
  })

  test('preserves the original read error', async () => {
    const error = new ReadError('[404] No Dataverse with alias: missing')
    const repository = {} as IDataverseInfoRepository
    repository.getTotalDownloadCount = jest.fn().mockRejectedValue(error)

    await expect(new GetTotalDownloadCount(repository).execute('missing')).rejects.toBe(error)
  })
})
