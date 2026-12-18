import { randomUUID } from 'node:crypto'
import { ApiConfig, ReadError, WriteError } from '../../../src'
import {
  createDataset,
  CreatedDatasetIdentifiers,
  deleteDatasetThumbnail,
  getDatasetThumbnail,
  getDatasetThumbnailCandidates,
  setDatasetThumbnailFromFile,
  uploadDatasetThumbnail
} from '../../../src/datasets'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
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

function authenticate(apiKey = process.env.TEST_API_KEY): void {
  ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.API_KEY, apiKey)
}

describe('Dataset thumbnail use cases', () => {
  const collectionAlias = `thumbnail-ft-${randomUUID()}`
  let collectionCreated = false
  let dataset: CreatedDatasetIdentifiers | undefined

  beforeAll(async () => {
    authenticate()
    await createCollectionViaApi(collectionAlias)
    collectionCreated = true
  })

  beforeEach(async () => {
    authenticate()
    dataset = undefined
    dataset = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO, collectionAlias)
  })

  afterEach(async () => {
    authenticate()
    if (dataset) {
      await deleteUnpublishedDatasetViaApi(dataset.numericId)
    }
  })

  afterAll(async () => {
    authenticate()
    if (collectionCreated) {
      await deleteCollectionViaApi(collectionAlias)
    }
  })

  test.each(['numeric', 'persistent'])(
    'completes the thumbnail lifecycle using %s IDs',
    async (kind) => {
      const created = dataset as CreatedDatasetIdentifiers
      const id = kind === 'numeric' ? created.numericId : created.persistentId

      expect(await getDatasetThumbnail.execute(id)).toBeUndefined()
      expect(await getDatasetThumbnailCandidates.execute(id)).toEqual([])

      await uploadDatasetThumbnail.execute(id, await readDatasetThumbnailFile())
      const customCandidates = await getDatasetThumbnailCandidates.execute(id)
      expect(customCandidates).toHaveLength(1)
      expect(customCandidates[0]).not.toHaveProperty('dataFileId')
      await expectPngThumbnail(await getDatasetThumbnail.execute(id), customCandidates[0])

      const uploaded = await uploadFileViaApi(created.numericId, datasetThumbnailFileName)
      const fileId = uploaded.data.data.files[0].dataFile.id as number
      await waitForNoLocks(created.numericId)
      const candidates = await getDatasetThumbnailCandidates.execute(id)
      expect(candidates).toHaveLength(2)
      const fileCandidate = candidates.find((candidate) => candidate.dataFileId === fileId)
      expect(fileCandidate).toBeDefined()
      expect(candidates).toContainEqual(customCandidates[0])

      await setDatasetThumbnailFromFile.execute(id, fileId)
      const selectedCandidates = await getDatasetThumbnailCandidates.execute(id)
      expect(selectedCandidates).toEqual([fileCandidate])
      await expectPngThumbnail(await getDatasetThumbnail.execute(id), selectedCandidates[0])

      await deleteDatasetThumbnail.execute(id)
      expect(await getDatasetThumbnail.execute(id)).toBeUndefined()
      expect(await getDatasetThumbnailCandidates.execute(id)).toEqual(selectedCandidates)

      // Resetting is reversible without uploading the dataset file again.
      await setDatasetThumbnailFromFile.execute(id, fileId)
      await expectPngThumbnail(await getDatasetThumbnail.execute(id), selectedCandidates[0])
    }
  )

  test('exposes a server rejection of corrupt image content as WriteError', async () => {
    const id = (dataset as CreatedDatasetIdentifiers).persistentId
    await expect(
      uploadDatasetThumbnail.execute(id, new Blob(['not an image'], { type: 'image/png' }))
    ).rejects.toBeInstanceOf(WriteError)
    expect(await getDatasetThumbnail.execute(id)).toBeUndefined()
    expect(await getDatasetThumbnailCandidates.execute(id)).toEqual([])
  })

  test('rejects selecting another dataset image through the exported use case', async () => {
    const id = (dataset as CreatedDatasetIdentifiers).persistentId
    const other = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO, collectionAlias)
    try {
      const uploaded = await uploadFileViaApi(other.numericId, datasetThumbnailFileName)
      const fileId = uploaded.data.data.files[0].dataFile.id as number
      await waitForNoLocks(other.numericId)
      await expect(setDatasetThumbnailFromFile.execute(id, fileId)).rejects.toBeInstanceOf(
        WriteError
      )
      expect(await getDatasetThumbnail.execute(id)).toBeUndefined()
      expect(await getDatasetThumbnailCandidates.execute(id)).toEqual([])
      expect(await getDatasetThumbnailCandidates.execute(other.numericId)).toEqual([
        expect.objectContaining({ dataFileId: fileId })
      ])
    } finally {
      await deleteUnpublishedDatasetViaApi(other.numericId)
    }
  })

  test('uploads JPEG content and returns a PNG preview through the public use cases', async () => {
    const id = (dataset as CreatedDatasetIdentifiers).persistentId
    await uploadDatasetThumbnail.execute(
      id,
      await readDatasetThumbnailFile(datasetThumbnailJpegFileName, 'image/jpeg')
    )
    const candidates = await getDatasetThumbnailCandidates.execute(id)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).not.toHaveProperty('dataFileId')
    await expectPngThumbnail(await getDatasetThumbnail.execute(id), candidates[0])
  })

  test('accepts a 500000-byte PNG and exposes rejection of 500001 bytes as WriteError', async () => {
    const id = (dataset as CreatedDatasetIdentifiers).persistentId
    const image = await readDatasetThumbnailFile()
    const maximumImage = new Blob([image, new Uint8Array(500_000 - image.size)], {
      type: 'image/png'
    })
    await uploadDatasetThumbnail.execute(id, maximumImage)
    const candidates = await getDatasetThumbnailCandidates.execute(id)
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).not.toHaveProperty('dataFileId')
    await expectPngThumbnail(await getDatasetThumbnail.execute(id), candidates[0])
    await deleteDatasetThumbnail.execute(id)

    const oversizedImage = new Blob([maximumImage, new Uint8Array(1)], { type: 'image/png' })
    await expect(uploadDatasetThumbnail.execute(id, oversizedImage)).rejects.toBeInstanceOf(
      WriteError
    )
    expect(await getDatasetThumbnail.execute(id)).toBeUndefined()
    expect(await getDatasetThumbnailCandidates.execute(id)).toEqual([])
  })

  test('rejects thumbnail management by an authenticated draft viewer', async () => {
    const created = dataset as CreatedDatasetIdentifiers
    const image = await readDatasetThumbnailFile()
    const uploaded = await uploadFileViaApi(created.numericId, datasetThumbnailFileName)
    const fileId = uploaded.data.data.files[0].dataFile.id as number
    await waitForNoLocks(created.numericId)
    await setDatasetThumbnailFromFile.execute(created.numericId, fileId)
    const candidates = await getDatasetThumbnailCandidates.execute(created.numericId)
    const original = await expectPngThumbnail(
      await getDatasetThumbnail.execute(created.numericId),
      candidates[0]
    )
    const viewer = await createDatasetThumbnailViewer(created.numericId)
    try {
      authenticate(viewer.apiKey)
      await expectPngThumbnail(
        await getDatasetThumbnail.execute(created.persistentId),
        candidates[0]
      )
      const candidateRequest = getDatasetThumbnailCandidates.execute(created.persistentId)
      await expect(candidateRequest).rejects.toBeInstanceOf(ReadError)
      await expect(candidateRequest).rejects.toThrow(/\[403\]/)
      for (const operation of [
        () => uploadDatasetThumbnail.execute(created.persistentId, image),
        () => setDatasetThumbnailFromFile.execute(created.persistentId, fileId),
        () => deleteDatasetThumbnail.execute(created.persistentId)
      ]) {
        const request = operation()
        await expect(request).rejects.toBeInstanceOf(WriteError)
        await expect(request).rejects.toThrow(/\[(?:401|403)\]/)
      }
    } finally {
      authenticate()
      await viewer.cleanup()
    }
    expect(await getDatasetThumbnailCandidates.execute(created.numericId)).toEqual(candidates)
    expect(
      await expectPngThumbnail(await getDatasetThumbnail.execute(created.numericId), candidates[0])
    ).toEqual(original)
  })

  test.each([
    {
      credentials: 'invalid',
      apiKey: TestConstants.TEST_DUMMY_API_KEY,
      expectedPreview: { status: 'rejected', reason: expect.any(ReadError) }
    },
    {
      credentials: 'anonymous',
      apiKey: undefined,
      expectedPreview: { status: 'fulfilled', value: undefined }
    }
  ])(
    'preserves a draft thumbnail after $credentials access attempts',
    async ({ apiKey, expectedPreview }) => {
      const created = dataset as CreatedDatasetIdentifiers
      const image = await readDatasetThumbnailFile()
      const uploaded = await uploadFileViaApi(created.numericId, datasetThumbnailFileName)
      const fileId = uploaded.data.data.files[0].dataFile.id as number
      await waitForNoLocks(created.numericId)
      await setDatasetThumbnailFromFile.execute(created.numericId, fileId)
      const candidates = await getDatasetThumbnailCandidates.execute(created.numericId)
      const original = await expectPngThumbnail(
        await getDatasetThumbnail.execute(created.numericId),
        candidates[0]
      )

      try {
        ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.API_KEY, apiKey)
        const preview = await getDatasetThumbnail.execute(created.persistentId).then(
          (value) => ({ status: 'fulfilled', value }),
          (reason) => ({ status: 'rejected', reason })
        )
        expect(preview).toEqual(expectedPreview)
        await expect(
          getDatasetThumbnailCandidates.execute(created.persistentId)
        ).rejects.toBeInstanceOf(ReadError)
        await expect(
          uploadDatasetThumbnail.execute(created.persistentId, image)
        ).rejects.toBeInstanceOf(WriteError)
        await expect(
          setDatasetThumbnailFromFile.execute(created.persistentId, fileId)
        ).rejects.toBeInstanceOf(WriteError)
        await expect(deleteDatasetThumbnail.execute(created.persistentId)).rejects.toBeInstanceOf(
          WriteError
        )
      } finally {
        authenticate()
      }
      expect(await getDatasetThumbnailCandidates.execute(created.numericId)).toEqual(candidates)
      expect(
        await expectPngThumbnail(
          await getDatasetThumbnail.execute(created.numericId),
          candidates[0]
        )
      ).toEqual(original)
    }
  )
})
