import axios from 'axios'
import { DatasetsRepository } from '../../../src/datasets/infra/repositories/DatasetsRepository'
import {
  ApiConfig,
  DataverseApiAuthMechanism
} from '../../../src/core/infra/repositories/ApiConfig'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'
import { WriteError } from '../../../src/core/domain/repositories/WriteError'
import { TestConstants } from '../../testHelpers/TestConstants'

const identifiers = [
  { datasetId: 7, path: '7' },
  {
    datasetId: TestConstants.TEST_DUMMY_PERSISTENT_ID,
    path: `:persistentId?persistentId=${encodeURIComponent(TestConstants.TEST_DUMMY_PERSISTENT_ID)}`
  },
  {
    datasetId: 'doi:10.5072/FK2/A&B?part=1#image',
    path: ':persistentId?persistentId=doi%3A10.5072%2FFK2%2FA%26B%3Fpart%3D1%23image'
  }
]
const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 128])
const httpError = (status: number, data: unknown) => ({
  isAxiosError: true,
  response: { status, data }
})
const expectedEndpoint = (path: string, operation = '') => {
  const [identifier, query] = path.split('?')
  return `${TestConstants.TEST_API_URL}/datasets/${identifier}/thumbnail${operation}${
    query ? `?${query}` : ''
  }`
}

describe('dataset thumbnail requests', () => {
  const sut = new DatasetsRepository()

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

  test.each(identifiers)(
    'maps candidates for $datasetId without inventing custom file IDs',
    async ({ datasetId, path }) => {
      jest.spyOn(axios, 'get').mockResolvedValue({
        data: {
          data: [
            { base64image: 'data:image/png;base64,file', dataFileId: 42 },
            { base64image: 'data:image/png;base64,custom' }
          ]
        }
      })

      const actual = await sut.getDatasetThumbnailCandidates(datasetId)

      expect(actual).toStrictEqual([
        { base64Image: 'data:image/png;base64,file', dataFileId: 42 },
        { base64Image: 'data:image/png;base64,custom' }
      ])
      expect(actual[1]).not.toHaveProperty('dataFileId')
      expect(axios.get).toHaveBeenCalledWith(
        expectedEndpoint(path, '/candidates'),
        TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_API_KEY
      )
    }
  )

  test('returns an empty candidate list when the dataset has no image', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: { data: [] } })
    await expect(sut.getDatasetThumbnailCandidates(7)).resolves.toStrictEqual([])
  })

  test('preserves file candidates when the server cannot generate their preview', async () => {
    jest.spyOn(axios, 'get').mockResolvedValue({
      data: {
        data: [
          { dataFileId: 84 },
          { base64image: 'data:image/png;base64,available', dataFileId: 42 }
        ]
      }
    })

    await expect(sut.getDatasetThumbnailCandidates(7)).resolves.toStrictEqual([
      { dataFileId: 84 },
      { base64Image: 'data:image/png;base64,available', dataFileId: 42 }
    ])
  })

  test.each([401, 403, 404, 500])(
    'does not hide a candidate-list HTTP %s error',
    async (status) => {
      jest
        .spyOn(axios, 'get')
        .mockRejectedValue(httpError(status, { message: 'Cannot list candidates' }))
      const request = sut.getDatasetThumbnailCandidates(7)
      await expect(request).rejects.toBeInstanceOf(ReadError)
      await expect(request).rejects.toThrow(`[${status}] Cannot list candidates`)
    }
  )

  test.each(identifiers)('reads exact PNG bytes for $datasetId', async ({ datasetId, path }) => {
    jest.spyOn(axios, 'get').mockResolvedValue({ data: pngBytes.buffer })

    const image = await sut.getDatasetThumbnail(datasetId)

    expect(image).toBeInstanceOf(Blob)
    expect(image?.type).toBe('image/png')
    expect(new Uint8Array(await (image as Blob).arrayBuffer())).toStrictEqual(pngBytes)
    expect(axios.get).toHaveBeenCalledWith(expectedEndpoint(path), {
      ...TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_API_KEY,
      responseType: 'arraybuffer'
    })
  })

  test('sends the bearer token when reading a private draft preview', async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.BEARER_TOKEN,
      undefined,
      undefined,
      () => TestConstants.TEST_DUMMY_BEARER_TOKEN
    )
    jest.spyOn(axios, 'get').mockResolvedValue({ data: pngBytes.buffer })

    const image = await sut.getDatasetThumbnail(7)

    expect(new Uint8Array(await (image as Blob).arrayBuffer())).toStrictEqual(pngBytes)
    expect(axios.get).toHaveBeenCalledWith(expectedEndpoint('7'), {
      ...TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_BEARER_TOKEN,
      responseType: 'arraybuffer'
    })
  })

  test('does not include bytes outside a Node buffer view in the preview', async () => {
    const padded = Buffer.concat([Buffer.from([99]), Buffer.from(pngBytes), Buffer.from([88])])
    jest.spyOn(axios, 'get').mockResolvedValue({ data: padded.subarray(1, padded.length - 1) })

    const image = await sut.getDatasetThumbnail(7)

    expect(new Uint8Array(await (image as Blob).arrayBuffer())).toStrictEqual(pngBytes)
    expect(image?.size).toBe(pngBytes.length)
  })

  test('retains cookie authentication for a session-based preview', async () => {
    ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.SESSION_COOKIE)
    jest.spyOn(axios, 'get').mockResolvedValue({ data: pngBytes.buffer })

    const image = await sut.getDatasetThumbnail(7)

    expect(image?.size).toBe(pngBytes.length)
    expect(axios.get).toHaveBeenCalledWith(expectedEndpoint('7'), {
      ...TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_SESSION_COOKIE,
      responseType: 'arraybuffer'
    })
  })

  test('returns undefined only when the thumbnail endpoint responds 404', async () => {
    jest
      .spyOn(axios, 'get')
      .mockRejectedValue(
        httpError(404, new TextEncoder().encode('{"message":"Thumbnail not available"}').buffer)
      )
    await expect(sut.getDatasetThumbnail(7)).resolves.toBeUndefined()
  })

  test.each([401, 403, 500])(
    'preserves a binary JSON HTTP %s error instead of showing a default preview',
    async (status) => {
      const message = 'Preview forbidden: accès refusé'
      jest
        .spyOn(axios, 'get')
        .mockRejectedValue(
          httpError(status, new TextEncoder().encode(JSON.stringify({ message })).buffer)
        )
      const request = sut.getDatasetThumbnail(7)
      await expect(request).rejects.toBeInstanceOf(ReadError)
      await expect(request).rejects.toThrow(`[${status}] ${message}`)
    }
  )

  test('keeps non-JSON binary failure bodies readable', async () => {
    jest
      .spyOn(axios, 'get')
      .mockRejectedValue(httpError(502, new TextEncoder().encode('Upstream unavailable')))
    const request = sut.getDatasetThumbnail(7)
    await expect(request).rejects.toBeInstanceOf(ReadError)
    await expect(request).rejects.toThrow('[502] Upstream unavailable')
  })

  test('does not turn a network failure into a missing thumbnail', async () => {
    jest.spyOn(axios, 'get').mockRejectedValue(new Error('Connection refused'))
    await expect(sut.getDatasetThumbnail(7)).rejects.toBeInstanceOf(ReadError)
  })

  test.each(identifiers)(
    'sets a dataset-owned file for $datasetId',
    async ({ datasetId, path }) => {
      jest.spyOn(axios, 'post').mockResolvedValue({ data: { status: 'OK' } })

      await expect(sut.setDatasetThumbnailFromFile(datasetId, 42)).resolves.toBeUndefined()

      expect(axios.post).toHaveBeenCalledWith(
        expectedEndpoint(path, '/42'),
        '',
        TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_API_KEY
      )
    }
  )

  test.each(identifiers)(
    'uploads the original image as multipart file for $datasetId',
    async ({ datasetId, path }) => {
      const post = jest.spyOn(axios, 'post').mockResolvedValue({ data: { status: 'OK' } })
      const file = new Blob([pngBytes], { type: 'image/png' })

      await expect(sut.uploadDatasetThumbnail(datasetId, file)).resolves.toBeUndefined()

      const [url, body, config] = post.mock.calls[0]
      const formData = body as FormData
      const uploadedFile = formData.get('file') as Blob
      expect(url).toBe(expectedEndpoint(path))
      expect(formData).toBeInstanceOf(FormData)
      expect(formData.getAll('file')).toHaveLength(1)
      expect(uploadedFile.type).toBe(file.type)
      expect(new Uint8Array(await uploadedFile.arrayBuffer())).toStrictEqual(pngBytes)
      expect(config).toStrictEqual({
        params: {},
        headers: {
          'X-Dataverse-Key': TestConstants.TEST_DUMMY_API_KEY,
          'Content-Type': undefined
        }
      })
    }
  )

  test.each(identifiers)('deletes the thumbnail for $datasetId', async ({ datasetId, path }) => {
    jest.spyOn(axios, 'delete').mockResolvedValue({ data: { status: 'OK' } })

    await expect(sut.deleteDatasetThumbnail(datasetId)).resolves.toBeUndefined()

    expect(axios.delete).toHaveBeenCalledWith(
      expectedEndpoint(path),
      TestConstants.TEST_EXPECTED_AUTHENTICATED_REQUEST_CONFIG_API_KEY
    )
  })

  test.each(['select', 'upload', 'delete'])(
    'reports %s failures as WriteError with the backend reason',
    async (operation) => {
      const error = httpError(403, { message: 'You cannot edit this dataset' })
      jest.spyOn(axios, 'post').mockRejectedValue(error)
      jest.spyOn(axios, 'delete').mockRejectedValue(error)
      const request =
        operation === 'select'
          ? sut.setDatasetThumbnailFromFile(7, 42)
          : operation === 'upload'
          ? sut.uploadDatasetThumbnail(7, new Blob([pngBytes], { type: 'image/png' }))
          : sut.deleteDatasetThumbnail(7)

      await expect(request).rejects.toBeInstanceOf(WriteError)
      await expect(request).rejects.toThrow('[403] You cannot edit this dataset')
    }
  )
})
