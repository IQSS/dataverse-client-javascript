import axios from 'axios'
import { ApiConfig, ReadError, RepositoryError, WriteError } from '../../../src'
import { ApiRepository } from '../../../src/core/infra/repositories/ApiRepository'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
import { TestConstants } from '../../testHelpers/TestConstants'

class TestApiRepository extends ApiRepository {
  public async getOptionalBinary(endpoint: string) {
    return await this.doGetOptionalBinary(endpoint)
  }
}

describe('RepositoryError', () => {
  test('exposes statusCode on ReadError and WriteError and preserves messages', () => {
    const readError = new ReadError('[404] Not found', 404)
    expect(readError).toBeInstanceOf(RepositoryError)
    expect(readError).toBeInstanceOf(ReadError)
    expect(readError.statusCode).toBe(404)
    expect(readError.message).toBe(
      'There was an error when reading the resource. Reason was: [404] Not found'
    )

    const writeError = new WriteError('[403] Forbidden', 403)
    expect(writeError).toBeInstanceOf(RepositoryError)
    expect(writeError).toBeInstanceOf(WriteError)
    expect(writeError.statusCode).toBe(403)
    expect(writeError.message).toBe(
      'There was an error when writing the resource. Reason was: [403] Forbidden'
    )
  })

  test('leaves statusCode undefined when omitted', () => {
    const readError = new ReadError('network error')
    const writeError = new WriteError()
    expect(readError.statusCode).toBeUndefined()
    expect(writeError.statusCode).toBeUndefined()
  })

  describe('ApiRepository statusCode propagation', () => {
    const sut = new TestApiRepository()

    beforeEach(() => {
      ApiConfig.init(
        TestConstants.TEST_API_URL,
        DataverseApiAuthMechanism.API_KEY,
        TestConstants.TEST_DUMMY_API_KEY
      )
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    test('populates statusCode on ReadError from doGet', async () => {
      jest.spyOn(axios, 'get').mockRejectedValue({
        response: { status: 404, data: { message: 'Not found' } }
      })

      let caught: ReadError | undefined
      await sut.doGet('/test').catch((e: ReadError) => (caught = e))

      expect(caught).toBeInstanceOf(ReadError)
      expect(caught?.statusCode).toBe(404)
      expect(caught?.message).toBe(
        'There was an error when reading the resource. Reason was: [404] Not found'
      )
    })

    test('populates statusCode on ReadError from doGetOptionalBinary on non-404 error', async () => {
      jest.spyOn(axios, 'get').mockRejectedValue({
        response: { status: 500, data: { message: 'Server error' } }
      })

      let caught: ReadError | undefined
      await sut.getOptionalBinary('/test').catch((e: ReadError) => (caught = e))

      expect(caught).toBeInstanceOf(ReadError)
      expect(caught?.statusCode).toBe(500)
      expect(caught?.message).toBe(
        'There was an error when reading the resource. Reason was: [500] Server error'
      )
    })

    test('populates statusCode on WriteError from doPost, doPut, and doDelete', async () => {
      jest.spyOn(axios, 'post').mockRejectedValue({
        response: { status: 401, data: { message: 'Unauthorized' } }
      })
      jest.spyOn(axios, 'put').mockRejectedValue({
        response: { status: 403, data: { message: 'Forbidden' } }
      })
      jest.spyOn(axios, 'delete').mockRejectedValue({
        response: { status: 500, data: { message: 'Internal error' } }
      })

      let postError: WriteError | undefined
      await sut.doPost('/test', {}).catch((e: WriteError) => (postError = e))
      expect(postError).toBeInstanceOf(WriteError)
      expect(postError?.statusCode).toBe(401)
      expect(postError?.message).toBe(
        'There was an error when writing the resource. Reason was: [401] Unauthorized'
      )

      let putError: WriteError | undefined
      await sut.doPut('/test', {}).catch((e: WriteError) => (putError = e))
      expect(putError).toBeInstanceOf(WriteError)
      expect(putError?.statusCode).toBe(403)
      expect(putError?.message).toBe(
        'There was an error when writing the resource. Reason was: [403] Forbidden'
      )

      let deleteError: WriteError | undefined
      await sut.doDelete('/test').catch((e: WriteError) => (deleteError = e))
      expect(deleteError).toBeInstanceOf(WriteError)
      expect(deleteError?.statusCode).toBe(500)
      expect(deleteError?.message).toBe(
        'There was an error when writing the resource. Reason was: [500] Internal error'
      )
    })

    test('leaves statusCode undefined for network errors and non-numeric status', async () => {
      jest.spyOn(axios, 'get').mockRejectedValueOnce(new Error('Network down'))
      let networkError: ReadError | undefined
      await sut.doGet('/test').catch((e: ReadError) => (networkError = e))
      expect(networkError).toBeInstanceOf(ReadError)
      expect(networkError?.statusCode).toBeUndefined()

      jest.spyOn(axios, 'get').mockRejectedValueOnce(TestConstants.TEST_ERROR_RESPONSE)
      let nonNumericError: ReadError | undefined
      await sut.doGet('/test').catch((e: ReadError) => (nonNumericError = e))
      expect(nonNumericError).toBeInstanceOf(ReadError)
      expect(nonNumericError?.statusCode).toBeUndefined()
    })
  })
})
