import { randomUUID } from 'node:crypto'
import { ApiConfig, ReadError, WriteError } from '../../../src'
import { createDataset, CreatedDatasetIdentifiers } from '../../../src/datasets'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
import { DatasetsRepository } from '../../../src/datasets/infra/repositories/DatasetsRepository'
import {
  createCollectionViaApi,
  deleteCollectionViaApi
} from '../../testHelpers/collections/collectionHelper'
import {
  deleteUnpublishedDatasetViaApi,
  waitForNoLocks
} from '../../testHelpers/datasets/datasetHelper'
import {
  createDatasetThumbnailViewer,
  datasetThumbnailJpegFileName,
  datasetThumbnailFileName,
  expectPngThumbnail,
  readDatasetThumbnailFile
} from '../../testHelpers/datasets/datasetThumbnailHelper'
import { uploadFileViaApi } from '../../testHelpers/files/filesHelper'
import { TestConstants } from '../../testHelpers/TestConstants'

const repository = new DatasetsRepository()

function authenticate(apiKey = process.env.TEST_API_KEY): void {
  ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.API_KEY, apiKey)
}

describe('DatasetsRepository thumbnail API', () => {
  const collectionAlias = `thumbnail-it-${randomUUID()}`
  let collectionCreated = false
  let dataset: CreatedDatasetIdentifiers
  let datasetIds: number[] = []

  beforeAll(async () => {
    authenticate()
    await createCollectionViaApi(collectionAlias)
    collectionCreated = true
  })

  beforeEach(async () => {
    authenticate()
    datasetIds = []
    dataset = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO, collectionAlias)
    datasetIds.push(dataset.numericId)
  })

  afterEach(async () => {
    authenticate()
    await Promise.all(datasetIds.map(deleteUnpublishedDatasetViaApi))
  })

  afterAll(async () => {
    authenticate()
    if (collectionCreated) {
      await deleteCollectionViaApi(collectionAlias)
    }
  })

  test.each(['numeric', 'persistent'])(
    'manages private-draft thumbnails by %s ID',
    async (kind) => {
      const id = kind === 'numeric' ? dataset.numericId : dataset.persistentId

      // This draft has no files, so there cannot be an automatically selected image.
      expect(await repository.getDatasetThumbnail(id)).toBeUndefined()
      expect(await repository.getDatasetThumbnailCandidates(id)).toEqual([])

      await repository.uploadDatasetThumbnail(id, await readDatasetThumbnailFile())
      const customCandidates = await repository.getDatasetThumbnailCandidates(id)
      expect(customCandidates).toHaveLength(1)
      expect(customCandidates[0]).not.toHaveProperty('dataFileId')
      await expectPngThumbnail(await repository.getDatasetThumbnail(id), customCandidates[0])

      await repository.deleteDatasetThumbnail(id)
      expect(await repository.getDatasetThumbnail(id)).toBeUndefined()
      expect(await repository.getDatasetThumbnailCandidates(id)).toEqual([])

      const uploaded = await uploadFileViaApi(dataset.numericId, datasetThumbnailFileName)
      const fileId = uploaded.data.data.files[0].dataFile.id as number
      await waitForNoLocks(dataset.numericId)
      const fileCandidates = await repository.getDatasetThumbnailCandidates(id)
      expect(fileCandidates).toEqual([
        expect.objectContaining({ dataFileId: fileId, base64Image: expect.any(String) })
      ])

      await repository.setDatasetThumbnailFromFile(id, fileId)
      await expectPngThumbnail(await repository.getDatasetThumbnail(id), fileCandidates[0])

      await repository.deleteDatasetThumbnail(id)
      expect(await repository.getDatasetThumbnail(id)).toBeUndefined()
      // Resetting the selected image must not delete the underlying dataset file.
      expect(await repository.getDatasetThumbnailCandidates(id)).toEqual(fileCandidates)
    }
  )

  test('rejects an image belonging to another dataset without changing the target', async () => {
    const otherDataset = await createDataset.execute(
      TestConstants.TEST_NEW_DATASET_DTO,
      collectionAlias
    )
    datasetIds.push(otherDataset.numericId)
    const uploaded = await uploadFileViaApi(otherDataset.numericId, datasetThumbnailFileName)
    const fileId = uploaded.data.data.files[0].dataFile.id as number
    await waitForNoLocks(otherDataset.numericId)

    await expect(
      repository.setDatasetThumbnailFromFile(dataset.persistentId, fileId)
    ).rejects.toBeInstanceOf(WriteError)
    expect(await repository.getDatasetThumbnail(dataset.numericId)).toBeUndefined()
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual([])
    expect(await repository.getDatasetThumbnailCandidates(otherDataset.numericId)).toEqual([
      expect.objectContaining({ dataFileId: fileId })
    ])
  })

  test('rejects corrupt image bytes even when their MIME type is image/png', async () => {
    const invalidImage = new Blob(['This is not a PNG image.'], { type: 'image/png' })
    await expect(
      repository.uploadDatasetThumbnail(dataset.numericId, invalidImage)
    ).rejects.toBeInstanceOf(WriteError)
    expect(await repository.getDatasetThumbnail(dataset.numericId)).toBeUndefined()
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual([])
  })

  test('converts a valid JPEG upload into a PNG preview and custom candidate', async () => {
    await repository.uploadDatasetThumbnail(
      dataset.persistentId,
      await readDatasetThumbnailFile(datasetThumbnailJpegFileName, 'image/jpeg')
    )
    const candidates = await repository.getDatasetThumbnailCandidates(dataset.numericId)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).not.toHaveProperty('dataFileId')
    await expectPngThumbnail(await repository.getDatasetThumbnail(dataset.numericId), candidates[0])
  })

  test('accepts exactly 500000 bytes and rejects 500001 bytes', async () => {
    const image = await readDatasetThumbnailFile()
    const maximumImage = new Blob([image, new Uint8Array(500_000 - image.size)], {
      type: 'image/png'
    })
    await repository.uploadDatasetThumbnail(dataset.persistentId, maximumImage)
    const candidates = await repository.getDatasetThumbnailCandidates(dataset.numericId)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).not.toHaveProperty('dataFileId')
    await expectPngThumbnail(await repository.getDatasetThumbnail(dataset.numericId), candidates[0])
    await repository.deleteDatasetThumbnail(dataset.numericId)

    const oversizedImage = new Blob([maximumImage, new Uint8Array(1)], { type: 'image/png' })
    await expect(
      repository.uploadDatasetThumbnail(dataset.persistentId, oversizedImage)
    ).rejects.toBeInstanceOf(WriteError)
    expect(await repository.getDatasetThumbnail(dataset.numericId)).toBeUndefined()
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual([])
  })

  test('allows authenticated draft viewing but rejects thumbnail edits without EditDataset', async () => {
    const image = await readDatasetThumbnailFile()
    const uploaded = await uploadFileViaApi(dataset.numericId, datasetThumbnailFileName)
    const fileId = uploaded.data.data.files[0].dataFile.id as number
    await waitForNoLocks(dataset.numericId)
    await repository.setDatasetThumbnailFromFile(dataset.numericId, fileId)
    const candidates = await repository.getDatasetThumbnailCandidates(dataset.numericId)
    const original = await expectPngThumbnail(
      await repository.getDatasetThumbnail(dataset.numericId),
      candidates[0]
    )
    const viewer = await createDatasetThumbnailViewer(dataset.numericId)
    try {
      authenticate(viewer.apiKey)
      await expectPngThumbnail(
        await repository.getDatasetThumbnail(dataset.persistentId),
        candidates[0]
      )
      const candidateRequest = repository.getDatasetThumbnailCandidates(dataset.persistentId)
      await expect(candidateRequest).rejects.toBeInstanceOf(ReadError)
      await expect(candidateRequest).rejects.toThrow(/\[403\]/)
      for (const operation of [
        () => repository.uploadDatasetThumbnail(dataset.persistentId, image),
        () => repository.setDatasetThumbnailFromFile(dataset.persistentId, fileId),
        () => repository.deleteDatasetThumbnail(dataset.persistentId)
      ]) {
        const request = operation()
        await expect(request).rejects.toBeInstanceOf(WriteError)
        await expect(request).rejects.toThrow(/\[(?:401|403)\]/)
      }
    } finally {
      authenticate()
      await viewer.cleanup()
    }
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual(candidates)
    expect(
      await expectPngThumbnail(
        await repository.getDatasetThumbnail(dataset.numericId),
        candidates[0]
      )
    ).toEqual(original)
  })

  test('reports invalid credentials as read and write errors', async () => {
    const image = await readDatasetThumbnailFile()
    try {
      authenticate(TestConstants.TEST_DUMMY_API_KEY)
      await expect(repository.getDatasetThumbnail(dataset.numericId)).rejects.toBeInstanceOf(
        ReadError
      )
      await expect(
        repository.getDatasetThumbnailCandidates(dataset.persistentId)
      ).rejects.toBeInstanceOf(ReadError)
      await expect(
        repository.uploadDatasetThumbnail(dataset.persistentId, image)
      ).rejects.toBeInstanceOf(WriteError)
      await expect(
        repository.setDatasetThumbnailFromFile(dataset.numericId, dataset.numericId)
      ).rejects.toBeInstanceOf(WriteError)
      await expect(repository.deleteDatasetThumbnail(dataset.numericId)).rejects.toBeInstanceOf(
        WriteError
      )
    } finally {
      authenticate()
    }
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual([])
    expect(await repository.getDatasetThumbnail(dataset.numericId)).toBeUndefined()
  })

  test('does not expose or allow anonymous changes to a private draft thumbnail', async () => {
    const image = await readDatasetThumbnailFile()
    const uploaded = await uploadFileViaApi(dataset.numericId, datasetThumbnailFileName)
    const fileId = uploaded.data.data.files[0].dataFile.id as number
    await waitForNoLocks(dataset.numericId)
    await repository.setDatasetThumbnailFromFile(dataset.numericId, fileId)
    const candidates = await repository.getDatasetThumbnailCandidates(dataset.numericId)
    const original = await expectPngThumbnail(
      await repository.getDatasetThumbnail(dataset.numericId),
      candidates[0]
    )

    try {
      ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.API_KEY)
      // The backend deliberately returns 404 for a draft the requester cannot see.
      expect(await repository.getDatasetThumbnail(dataset.persistentId)).toBeUndefined()
      await expect(
        repository.getDatasetThumbnailCandidates(dataset.numericId)
      ).rejects.toBeInstanceOf(ReadError)
      await expect(
        repository.uploadDatasetThumbnail(dataset.numericId, image)
      ).rejects.toBeInstanceOf(WriteError)
      await expect(
        repository.setDatasetThumbnailFromFile(dataset.persistentId, fileId)
      ).rejects.toBeInstanceOf(WriteError)
      await expect(repository.deleteDatasetThumbnail(dataset.persistentId)).rejects.toBeInstanceOf(
        WriteError
      )
    } finally {
      authenticate()
    }
    expect(await repository.getDatasetThumbnailCandidates(dataset.numericId)).toEqual(candidates)
    expect(
      await expectPngThumbnail(
        await repository.getDatasetThumbnail(dataset.numericId),
        candidates[0]
      )
    ).toEqual(original)
  })
})
