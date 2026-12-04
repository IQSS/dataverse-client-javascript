import {
  createMultipartFileBlob,
  createSinglepartFileBlob
} from '../../testHelpers/files/filesHelper'
import { IFilesRepository } from '../../../src/files/domain/repositories/IFilesRepository'
import { ApiConfig, ReadError } from '../../../src'
import { DirectUploadClient } from '../../../src/files/infra/clients/DirectUploadClient'
import { UrlGenerationError } from '../../../src/files/infra/clients/errors/UrlGenerationError'
import {
  createMultipartFileUploadDestinationModel,
  createSingleFileUploadDestinationModel
} from '../../testHelpers/files/fileUploadDestinationHelper'
import axios from 'axios'
import { FileUploadError } from '../../../src/files/infra/clients/errors/FileUploadError'
import { MultipartCompletionError } from '../../../src/files/infra/clients/errors/MultipartCompletionError'
import { FilePartUploadError } from '../../../src/files/infra/clients/errors/FilePartUploadError'
import { MultipartAbortError } from '../../../src/files/infra/clients/errors/MultipartAbortError'
import { TestConstants } from '../../testHelpers/TestConstants'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
import { FileUploadDestination } from '../../../src/files/domain/models/FileUploadDestination'

describe('constructor', () => {
  test('honors a legacy numeric second argument as maxMultipartRetries', () => {
    const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
    const sut = new DirectUploadClient(
      filesRepositoryStub,
      1 as unknown as ConstructorParameters<typeof DirectUploadClient>[1]
    )
    expect((sut as unknown as { maxMultipartRetries: number }).maxMultipartRetries).toBe(1)
  })
})

describe('uploadFile', () => {
  beforeEach(() => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      TestConstants.TEST_DUMMY_API_KEY
    )
    jest.clearAllMocks()
  })

  describe('Single part file', () => {
    let testFile: File

    beforeAll(async () => {
      testFile = await createSinglepartFileBlob()
    })

    test('should return UrlGenerationError when repository raises error on URL generation', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockRejectedValue(new ReadError('test'))

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await expect(sut.uploadFile(1, testFile, progressMock, abortController)).rejects.toThrow(
        UrlGenerationError
      )
    })

    test('should return FileUploadError when there is an error on single file upload', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockResolvedValue(createSingleFileUploadDestinationModel())

      jest.spyOn(axios, 'put').mockRejectedValue('error')

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await expect(sut.uploadFile(1, testFile, progressMock, abortController)).rejects.toThrow(
        FileUploadError
      )
    })

    test('should storage identifier on operation success', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const testDestination: FileUploadDestination = createSingleFileUploadDestinationModel()
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)
      filesRepositoryStub.addUploadedFilesToDataset = jest.fn().mockResolvedValue(undefined)

      jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      const actual = await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(actual).toEqual(testDestination.storageId)
    })

    test('should include S3 tagging header when upload destination provides tagging', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const testDestination: FileUploadDestination = {
        ...createSingleFileUploadDestinationModel(),
        tagging: 'dv-state=temp'
      }
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)

      const axiosPutSpy = jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(axiosPutSpy).toHaveBeenCalledWith(
        testDestination.urls[0],
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-amz-tagging': 'dv-state=temp'
          })
        })
      )
    })

    test('should default to dv-state=temp tagging when upload destination omits tagging and the URL is signed for it', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const testDestination: FileUploadDestination = createSingleFileUploadDestinationModel()
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)

      const axiosPutSpy = jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(axiosPutSpy).toHaveBeenCalledWith(
        testDestination.urls[0],
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-amz-tagging': 'dv-state=temp'
          })
        })
      )
    })

    test('should omit the S3 tagging header when upload destination omits tagging and the URL is not signed for it', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const singleFileDestination = createSingleFileUploadDestinationModel()
      const testDestination: FileUploadDestination = {
        ...singleFileDestination,
        urls: [
          singleFileDestination.urls[0].replace(
            'X-Amz-SignedHeaders=host%3Bx-amz-tagging',
            'X-Amz-SignedHeaders=host'
          )
        ]
      }
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)

      const axiosPutSpy = jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(testDestination.urls[0]).toContain('X-Amz-SignedHeaders=host&')
      expect(axiosPutSpy).toHaveBeenCalledWith(
        testDestination.urls[0],
        expect.anything(),
        expect.objectContaining({
          headers: expect.not.objectContaining({
            'x-amz-tagging': expect.anything()
          })
        })
      )
    })

    test('should omit the S3 tagging header when upload destination explicitly returns empty tagging', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const testDestination: FileUploadDestination = {
        ...createSingleFileUploadDestinationModel(),
        tagging: ''
      }
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)

      const axiosPutSpy = jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub)

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(axiosPutSpy).toHaveBeenCalledWith(
        testDestination.urls[0],
        expect.anything(),
        expect.objectContaining({
          headers: expect.not.objectContaining({
            'x-amz-tagging': expect.anything()
          })
        })
      )
    })

    test('should use configured file upload timeout', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      const testDestination: FileUploadDestination = createSingleFileUploadDestinationModel()
      filesRepositoryStub.getFileUploadDestination = jest.fn().mockResolvedValue(testDestination)

      const axiosPutSpy = jest.spyOn(axios, 'put').mockResolvedValue(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub, { fileUploadTimeoutMs: 30_000 })

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(axiosPutSpy).toHaveBeenCalledWith(
        testDestination.urls[0],
        expect.anything(),
        expect.objectContaining({
          timeout: 30_000
        })
      )
    })
  })

  describe('Multiple parts file', () => {
    let testFile: File

    const successfulPartResponse = {
      data: {},
      status: 200,
      statusText: 'OK',
      headers: { etag: 'test' },
      config: {}
    }

    beforeAll(async () => {
      testFile = await createMultipartFileBlob()
    })

    test('should return FilePartUploadError when there is an error on multipart file upload and abort endpoint call works', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockResolvedValue(createMultipartFileUploadDestinationModel())

      jest.spyOn(axios, 'delete').mockResolvedValue(undefined)
      jest.spyOn(axios, 'put').mockRejectedValue('error')

      const sut = new DirectUploadClient(filesRepositoryStub, { maxMultipartRetries: 1 })

      const progressMock = jest.fn()
      const abortController = new AbortController()

      await expect(sut.uploadFile(1, testFile, progressMock, abortController)).rejects.toThrow(
        FilePartUploadError
      )

      expect(axios.delete).toHaveBeenCalledWith(
        `${ApiConfig.dataverseApiUrl}/datasets/mpupload/testAbort`,
        {
          headers: { 'Content-Type': 'application/json', 'X-Dataverse-Key': 'dummyApiKey' },
          params: {}
        }
      )
    })

    test('should return MultipartAbortError when there is an error on multipart file upload and abort endpoint call fails', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockResolvedValue(createMultipartFileUploadDestinationModel())

      jest.spyOn(axios, 'delete').mockRejectedValue('error')
      jest.spyOn(axios, 'put').mockRejectedValue('error')

      const progressMock = jest.fn()
      const abortController = new AbortController()

      const sut = new DirectUploadClient(filesRepositoryStub, { maxMultipartRetries: 1 })

      await expect(sut.uploadFile(1, testFile, progressMock, abortController)).rejects.toThrow(
        MultipartAbortError
      )
    })

    test('should return MultipartCompletionError when there is an error on multipart file completion', async () => {
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockResolvedValue(createMultipartFileUploadDestinationModel())

      jest
        .spyOn(axios, 'put')
        .mockResolvedValueOnce(successfulPartResponse)
        .mockResolvedValueOnce(successfulPartResponse)
        .mockRejectedValueOnce(new Error('Third call failed'))

      const progressMock = jest.fn()
      const abortController = new AbortController()

      const sut = new DirectUploadClient(filesRepositoryStub, { maxMultipartRetries: 1 })
      await expect(sut.uploadFile(1, testFile, progressMock, abortController)).rejects.toThrow(
        MultipartCompletionError
      )

      expect(axios.put).toHaveBeenCalledTimes(3)
    })

    test('should return storage identifier on operation success', async () => {
      const testMultipartDestination = createMultipartFileUploadDestinationModel()
      const filesRepositoryStub: IFilesRepository = {} as IFilesRepository
      filesRepositoryStub.getFileUploadDestination = jest
        .fn()
        .mockResolvedValue(testMultipartDestination)
      filesRepositoryStub.addUploadedFilesToDataset = jest.fn().mockResolvedValue(undefined)

      jest
        .spyOn(axios, 'put')
        .mockResolvedValueOnce(successfulPartResponse)
        .mockResolvedValueOnce(successfulPartResponse)
        .mockResolvedValueOnce(undefined)

      const sut = new DirectUploadClient(filesRepositoryStub, { maxMultipartRetries: 1 })

      const progressMock = jest.fn()
      const abortController = new AbortController()

      const actual = await sut.uploadFile(1, testFile, progressMock, abortController)

      expect(actual).toEqual(testMultipartDestination.storageId)
    })
  })
})
