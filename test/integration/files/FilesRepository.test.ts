import * as crypto from 'crypto'
import { FilesRepository } from '../../../src/files/infra/repositories/FilesRepository'
import {
  ApiConfig,
  DataverseApiAuthMechanism
} from '../../../src/core/infra/repositories/ApiConfig'
import { TestConstants } from '../../testHelpers/TestConstants'
import {
  createMultipartFileBlob,
  createSinglepartFileBlob,
  registerFileViaApi,
  uploadFileViaApi,
  testTextFile1Name,
  testTextFile2Name,
  testTextFile3Name,
  testTabFile4Name
} from '../../testHelpers/files/filesHelper'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'
import {
  FileSearchCriteria,
  FileAccessStatus,
  FileOrderCriteria
} from '../../../src/files/domain/models/FileCriteria'
import {
  DatasetNotNumberedVersion,
  CreatedDatasetIdentifiers,
  createDataset,
  Dataset
} from '../../../src/datasets'
import { FileModel } from '../../../src/files/domain/models/FileModel'
import { FileCounts } from '../../../src/files/domain/models/FileCounts'
import { FileCitationFormat } from '../../../src/files/domain/models/FileCitationFormat'
import {
  FileDownloadSizeMode,
  WriteError,
  VersionUpdateType,
  deaccessionDataset,
  restrictFile,
  getDatasetFiles,
  getMaxEmbargoDurationInMonths,
  publishDataset,
  updateFileMetadata
} from '../../../src'
import { createBuiltInUser } from '../../testHelpers/users/builtinUserApiHelper'
import {
  deaccessionDatasetViaApi,
  publishDatasetViaApi,
  waitForNoLocks,
  deletePublishedDatasetViaApi,
  deleteUnpublishedDatasetViaApi
} from '../../testHelpers/datasets/datasetHelper'
import {
  createCollectionViaApi,
  deleteCollectionViaApi,
  publishCollectionViaApi,
  setStorageDriverViaApi
} from '../../testHelpers/collections/collectionHelper'
import { RestrictFileDTO } from '../../../src/files/domain/dtos/RestrictFileDTO'
import { DatasetsRepository } from '../../../src/datasets/infra/repositories/DatasetsRepository'
import { FileVersionSummaryInfo } from '../../../src/files/domain/models/FileVersionSummaryInfo'
import { DatasetVersionState } from '../../../src/datasets'
import { DirectUploadClient } from '../../../src/files/infra/clients/DirectUploadClient'

describe('FilesRepository', () => {
  const sut: FilesRepository = new FilesRepository()
  const sutDataset: DatasetsRepository = new DatasetsRepository()

  let testDatasetIds: CreatedDatasetIdentifiers

  const testCategoryName = 'testCategory'

  const nonExistentFiledId = 200

  const latestDatasetVersionId = DatasetNotNumberedVersion.LATEST

  let testFileId: number
  let testFilePersistentId: string

  beforeAll(async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      process.env.TEST_API_KEY
    )
    try {
      testDatasetIds = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO)
    } catch (error) {
      throw new Error('Tests beforeAll(): Error while creating test dataset')
    }
    // Uploading test file 1 with some categories
    const uploadFileResponse = await uploadFileViaApi(testDatasetIds.numericId, testTextFile1Name, {
      categories: [testCategoryName]
    }).catch(() => {
      throw new Error(`Tests beforeAll(): Error while uploading file ${testTextFile1Name}`)
    })
    // Uploading test file 2
    await uploadFileViaApi(testDatasetIds.numericId, testTextFile2Name).catch(() => {
      throw new Error(`Tests beforeAll(): Error while uploading file ${testTextFile2Name}`)
    })
    // Uploading test file 3
    await uploadFileViaApi(testDatasetIds.numericId, testTextFile3Name).catch(() => {
      throw new Error(`Tests beforeAll(): Error while uploading file ${testTextFile3Name}`)
    })
    // Uploading test file 4
    await uploadFileViaApi(testDatasetIds.numericId, testTabFile4Name).catch(() => {
      throw new Error(`Tests beforeAll(): Error while uploading file ${testTabFile4Name}`)
    })
    // Registering test file 1

    await registerFileViaApi(uploadFileResponse.data.data.files[0].dataFile.id).catch(() => {
      throw new Error(`Tests beforeAll(): Error while registering file ${testTextFile1Name}`)
    })
    const filesSubset = await sut.getDatasetFiles(
      testDatasetIds.numericId,
      latestDatasetVersionId,
      false,
      FileOrderCriteria.NAME_AZ
    )
    testFileId = filesSubset.files[0].id
    testFilePersistentId = filesSubset.files[0].persistentId
  })

  afterAll(async () => {
    try {
      await deletePublishedDatasetViaApi(testDatasetIds.persistentId)
    } catch (error) {
      throw new Error('Tests afterAll(): Error while deleting test dataset')
    }
  })

  describe('getDatasetFiles', () => {
    const testFileCriteria = new FileSearchCriteria()
      .withContentType('text/plain')
      .withAccessStatus(FileAccessStatus.PUBLIC)

    describe('by numeric id', () => {
      test('should return all files filtering by dataset id and version id', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.numericId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ
        )

        expect(actual.files).toHaveLength(4)
        expect(actual.files[0].name).toBe(testTextFile1Name)
        expect(actual.files[1].name).toBe(testTextFile2Name)
        expect(actual.files[2].name).toBe(testTextFile3Name)
        expect(actual.files[3].name).toBe(testTabFile4Name)
        expect(actual.totalFilesCount).toBe(4)
      })

      test('should return correct files filtering by dataset id, version id, and paginating', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.numericId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ,
          3,
          3,
          undefined
        )

        expect(actual.files).toHaveLength(1)
        expect(actual.files[0].name).toBe(testTabFile4Name)
        expect(actual.totalFilesCount).toBe(4)
      })

      test('should return correct files filtering by dataset id, version id, and applying newest file criteria', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.numericId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NEWEST,
          undefined,
          undefined,
          testFileCriteria
        )

        expect(actual.files).toHaveLength(3)
        expect(actual.files[0].name).toBe(testTextFile3Name)
        expect(actual.files[1].name).toBe(testTextFile2Name)
        expect(actual.files[2].name).toBe(testTextFile1Name)
        expect(actual.totalFilesCount).toBe(3)
      })

      test('should return error when dataset does not exist', async () => {
        const nonExistentTestDatasetId = 100
        const errorExpected: ReadError = new ReadError(
          `[404] Dataset with ID ${nonExistentTestDatasetId} not found.`
        )

        await expect(
          sut.getDatasetFiles(
            nonExistentTestDatasetId,
            latestDatasetVersionId,
            false,
            FileOrderCriteria.NAME_AZ
          )
        ).rejects.toThrow(errorExpected)
      })
    })

    describe('by persistent id', () => {
      test('should return all files filtering by persistent id and version id', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.persistentId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ
        )

        expect(actual.files).toHaveLength(4)
        expect(actual.files[0].name).toBe(testTextFile1Name)
        expect(actual.files[1].name).toBe(testTextFile2Name)
        expect(actual.files[2].name).toBe(testTextFile3Name)
        expect(actual.files[3].name).toBe(testTabFile4Name)
        expect(actual.totalFilesCount).toBe(4)
      })

      test('should return correct files filtering by persistent id, version id, and paginating', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.persistentId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ,
          3,
          3,
          undefined
        )

        expect(actual.files).toHaveLength(1)
        expect(actual.files[0].name).toBe(testTabFile4Name)
        expect(actual.totalFilesCount).toBe(4)
      })

      test('should return correct files filtering by persistent id, version id, and applying newest file criteria', async () => {
        const actual = await sut.getDatasetFiles(
          testDatasetIds.persistentId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NEWEST,
          undefined,
          undefined,
          testFileCriteria
        )

        expect(actual.files).toHaveLength(3)
        expect(actual.files[0].name).toBe(testTextFile3Name)
        expect(actual.files[1].name).toBe(testTextFile2Name)
        expect(actual.files[2].name).toBe(testTextFile1Name)
        expect(actual.totalFilesCount).toBe(3)
      })

      test('should return error when dataset does not exist', async () => {
        const testWrongPersistentId = 'wrongPersistentId'
        const errorExpected = new ReadError(
          `[400] Bad dataset ID number: ${testWrongPersistentId}.`
        )

        await expect(
          sut.getDatasetFiles(
            testWrongPersistentId,
            latestDatasetVersionId,
            false,
            FileOrderCriteria.NAME_AZ
          )
        ).rejects.toThrow(errorExpected)
      })
    })
  })

  describe('getDatasetFileCounts', () => {
    const expectedFileCounts: FileCounts = {
      total: 4,
      perContentType: [
        {
          contentType: 'text/plain',
          count: 3
        },
        {
          contentType: 'text/tab-separated-values',
          count: 1
        }
      ],
      perAccessStatus: [
        {
          accessStatus: FileAccessStatus.PUBLIC,
          count: 4
        }
      ],
      perCategoryName: [
        {
          categoryName: testCategoryName,
          count: 1
        }
      ]
    }

    test('should return file count filtering by numeric id', async () => {
      const actual = await sut.getDatasetFileCounts(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false
      )

      expect(actual.total).toBe(expectedFileCounts.total)
      expect(actual.perContentType).toEqual(
        expect.arrayContaining(expectedFileCounts.perContentType)
      )
      expect(actual.perAccessStatus).toEqual(expectedFileCounts.perAccessStatus)
      expect(actual.perCategoryName).toEqual(expectedFileCounts.perCategoryName)
    })

    test('should return file count filtering by numeric id and applying category criteria', async () => {
      const expectedFileCountsForCriteria: FileCounts = {
        total: 1,
        perContentType: [
          {
            contentType: 'text/plain',
            count: 1
          }
        ],
        perAccessStatus: [
          {
            accessStatus: FileAccessStatus.PUBLIC,
            count: 1
          }
        ],
        perCategoryName: [
          {
            categoryName: testCategoryName,
            count: 1
          }
        ]
      }
      const testCriteria = new FileSearchCriteria().withCategoryName(testCategoryName)
      const actual = await sut.getDatasetFileCounts(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        testCriteria
      )

      expect(actual.total).toBe(expectedFileCountsForCriteria.total)
      expect(actual.perContentType).toEqual(expectedFileCountsForCriteria.perContentType)
      expect(actual.perAccessStatus).toEqual(expectedFileCountsForCriteria.perAccessStatus)
      expect(actual.perCategoryName).toEqual(expectedFileCountsForCriteria.perCategoryName)
    })

    test('should return file count filtering by persistent id', async () => {
      const actual = await sut.getDatasetFileCounts(
        testDatasetIds.persistentId,
        latestDatasetVersionId,
        false
      )

      expect(actual.total).toBe(expectedFileCounts.total)
      expect(actual.perContentType).toEqual(
        expect.arrayContaining(expectedFileCounts.perContentType)
      )
      expect(actual.perAccessStatus).toEqual(expectedFileCounts.perAccessStatus)
      expect(actual.perCategoryName).toEqual(expectedFileCounts.perCategoryName)
    })
  })

  describe('getDatasetFilesTotalDownloadSize', () => {
    const expectedTotalDownloadSize = 193 // 193 bytes

    test('should return total download size filtering by numeric id and ignoring original tabular size', async () => {
      const actual = await sut.getDatasetFilesTotalDownloadSize(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileDownloadSizeMode.ORIGINAL
      )
      expect(actual).toBe(expectedTotalDownloadSize)
    })

    test('should return total download size filtering by persistent id and ignoring original tabular size', async () => {
      const actual = await sut.getDatasetFilesTotalDownloadSize(
        testDatasetIds.persistentId,
        latestDatasetVersionId,
        false,
        FileDownloadSizeMode.ORIGINAL
      )
      expect(actual).toBe(expectedTotalDownloadSize)
    })

    test('should return total download size filtering by numeric id, ignoring original tabular size and applying category criteria', async () => {
      const expectedTotalDownloadSizeForCriteria = 12 // 12 bytes
      const testCriteria = new FileSearchCriteria().withCategoryName(testCategoryName)
      const actual = await sut.getDatasetFilesTotalDownloadSize(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileDownloadSizeMode.ORIGINAL,
        testCriteria
      )
      expect(actual).toBe(expectedTotalDownloadSizeForCriteria)
    })
  })

  describe('getFileDownloadCount', () => {
    test('should return count filtering by file id and version id', async () => {
      const currentTestFilesSubset = await sut.getDatasetFiles(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = currentTestFilesSubset.files[0]
      const actual = await sut.getFileDownloadCount(testFile.id)
      expect(actual).toBe(0)
    })

    test('should return error when file does not exist', async () => {
      const expectedError = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.getFileDownloadCount(nonExistentFiledId)).rejects.toThrow(expectedError)
    })
  })

  describe('getFileUserPermissions', () => {
    test('should return user permissions filtering by file id and version id', async () => {
      const currentTestFilesSubset = await sut.getDatasetFiles(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = currentTestFilesSubset.files[0]
      const actual = await sut.getFileUserPermissions(testFile.id)

      expect(actual.canDownloadFile).toBe(true)
      expect(actual.canManageFilePermissions).toBe(true)
      expect(actual.canEditOwnerDataset).toBe(true)
    })

    test('should return error when file does not exist', async () => {
      const errorExpected = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.getFileUserPermissions(nonExistentFiledId)).rejects.toThrow(errorExpected)
    })
  })

  describe('getFileDataTables', () => {
    test('should return data tables filtering by tabular file id and version id', async () => {
      const currentTestFilesSubset = await sut.getDatasetFiles(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = currentTestFilesSubset.files[3]
      const actual = await sut.getFileDataTables(testFile.id)
      expect(actual[0].varQuantity).toBe(3)
    })

    test('should return error when file is not tabular and version id', async () => {
      const currentTestFilesSubset = await sut.getDatasetFiles(
        testDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = currentTestFilesSubset.files[0]

      const errorExpected = new ReadError(
        '[400] This operation is only available for tabular files.'
      )

      await expect(sut.getFileDataTables(testFile.id)).rejects.toThrow(errorExpected)
    })

    test('should return error when file does not exist', async () => {
      const errorExpected = new ReadError('[404] File not found for given id.')

      await expect(sut.getFileDataTables(nonExistentFiledId)).rejects.toThrow(errorExpected)
    })
  })

  describe('getFile', () => {
    describe('by numeric id', () => {
      test('should return file when providing a valid id', async () => {
        const actual: FileModel = (await sut.getFile(
          testFileId,
          DatasetNotNumberedVersion.LATEST,
          false,
          false
        )) as FileModel

        expect(actual.name).toBe(testTextFile1Name)
      })

      test('should return file draft when providing a valid id and version is draft', async () => {
        const actual: FileModel = (await sut.getFile(
          testFileId,
          DatasetNotNumberedVersion.DRAFT,
          false,
          false
        )) as FileModel

        expect(actual.name).toBe(testTextFile1Name)
      })

      test('should return file and dataset when providing id, version, and returnDatasetVersion is true', async () => {
        const actual = (await sut.getFile(
          testFileId,
          DatasetNotNumberedVersion.DRAFT,
          true,
          false
        )) as [FileModel, Dataset]

        expect(actual[0].name).toBe(testTextFile1Name)
        expect(actual[1].id).toBe(testDatasetIds.numericId)
      })

      test('should return error when file does not exist', async () => {
        const expectedError = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)

        await expect(
          sut.getFile(nonExistentFiledId, DatasetNotNumberedVersion.LATEST, false, false)
        ).rejects.toThrow(expectedError)
      })
    })

    describe('getFile with deaccessioned dataset', () => {
      const testTextFile1Name = 'test-file-1.txt'

      let deaccessionedFileTestDatasetIds: CreatedDatasetIdentifiers
      let deaccessionedTestFileId: number

      beforeAll(async () => {
        deaccessionedFileTestDatasetIds = await createDataset.execute(
          TestConstants.TEST_NEW_DATASET_DTO
        )

        await uploadFileViaApi(deaccessionedFileTestDatasetIds.numericId, testTextFile1Name).catch(
          () => {
            throw new Error(`Error while uploading file ${testTextFile1Name}`)
          }
        )

        await publishDatasetViaApi(deaccessionedFileTestDatasetIds.numericId).catch(() => {
          throw new Error('Error while publishing test Dataset')
        })

        await waitForNoLocks(deaccessionedFileTestDatasetIds.numericId, 10).catch(() => {
          throw new Error('Error while waiting for no locks')
        })

        const datasetFiles = await sut.getDatasetFiles(
          deaccessionedFileTestDatasetIds.numericId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ
        )
        deaccessionedTestFileId = datasetFiles.files[0].id

        await deaccessionDatasetViaApi(deaccessionedFileTestDatasetIds.numericId, '1.0').catch(
          () => {
            throw new Error('Error while deaccessioning the dataset')
          }
        )
      })

      afterAll(async () => {
        await deletePublishedDatasetViaApi(deaccessionedFileTestDatasetIds.persistentId).catch(
          () => {
            throw new Error('Error while deleting the test dataset')
          }
        )
      })

      test('should return file if dataset is deaccessioned, and includeDeaccessioned is true', async () => {
        const actual = (await sut.getFile(deaccessionedTestFileId, '1.0', false, true)) as FileModel

        expect(actual.name).toBe(testTextFile1Name)
      })

      test('should throw error if dataset is deaccessioned, and includeDeaccessioned is false', async () => {
        const expectedError = new ReadError(
          `[404] "File metadata for file with id ${deaccessionedTestFileId} in dataset version 1.0 not found"`
        )

        await expect(sut.getFile(deaccessionedTestFileId, '1.0', false, false)).rejects.toThrow(
          expectedError
        )
      })
    })

    describe('by persistent id', () => {
      test('should return file when providing a valid persistent id', async () => {
        const actual = (await sut.getFile(
          testFilePersistentId,
          DatasetNotNumberedVersion.LATEST,
          false,
          false
        )) as FileModel

        expect(actual.name).toBe(testTextFile1Name)
      })

      test('should return file draft when providing a valid persistent id and version is draft', async () => {
        const actual = (await sut.getFile(
          testFilePersistentId,
          DatasetNotNumberedVersion.DRAFT,
          false,
          false
        )) as FileModel

        expect(actual.name).toBe(testTextFile1Name)
      })

      test('should return error when file does not exist', async () => {
        const nonExistentFiledPersistentId = 'nonExistentFiledPersistentId'
        const expectedError = new ReadError(
          `[404] Datafile with Persistent ID ${nonExistentFiledPersistentId} not found.`
        )

        await expect(
          sut.getFile(nonExistentFiledPersistentId, DatasetNotNumberedVersion.LATEST, false, false)
        ).rejects.toThrow(expectedError)
      })
    })
  })

  describe('getFileCitation', () => {
    test('should return citation when file exists', async () => {
      const actualFileCitation = await sut.getFileCitation(
        testFileId,
        DatasetNotNumberedVersion.LATEST,
        false
      )

      expect(typeof actualFileCitation).toEqual(expect.any(String))
    })

    test('should return citation when dataset is deaccessioned', async () => {
      await publishDatasetViaApi(testDatasetIds.numericId).catch(() => {
        throw new Error('Error while publishing test Dataset')
      })

      await waitForNoLocks(testDatasetIds.numericId, 10).catch(() => {
        throw new Error('Error while waiting for no locks')
      })

      await deaccessionDatasetViaApi(testDatasetIds.numericId, '1.0').catch(() => {
        throw new Error('Error while deaccessioning test Dataset')
      })

      const actualFileCitation = await sut.getFileCitation(
        testFileId,
        DatasetNotNumberedVersion.LATEST,
        true
      )

      expect(typeof actualFileCitation).toEqual(expect.any(String))
    })

    test('should return error when file does not exist', async () => {
      const errorExpected = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(
        sut.getFileCitation(nonExistentFiledId, DatasetNotNumberedVersion.LATEST, false)
      ).rejects.toThrow(errorExpected)
    })
  })

  describe('getFileCitationByFormat', () => {
    describe('version-specific file citations', () => {
      const alias = `citationVersion${Date.now()}`
      const originalLabel = 'test-file-1.txt'
      const draftLabel = 'renamed-citation-file.txt'
      let dataset: CreatedDatasetIdentifiers
      let fileId: number
      let persistentId: string
      let otherUserKey: string

      const authenticate = (key?: string) => {
        ApiConfig.init(TestConstants.TEST_API_URL, DataverseApiAuthMechanism.API_KEY, key)
      }

      beforeAll(async () => {
        authenticate(process.env.TEST_API_KEY)
        await createCollectionViaApi(alias)
        await publishCollectionViaApi(alias)
        dataset = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO, alias)
        await uploadFileViaApi(dataset.numericId, originalLabel)
        const files = await getDatasetFiles.execute(dataset.numericId)
        fileId = files.files[0].id
        await registerFileViaApi(fileId)
        persistentId = (await getDatasetFiles.execute(dataset.numericId)).files[0].persistentId
        await publishDataset.execute(dataset.numericId, VersionUpdateType.MAJOR)
        await waitForNoLocks(dataset.numericId)
        await updateFileMetadata.execute(fileId, { label: draftLabel })
        otherUserKey = await createBuiltInUser(`citationReader${Date.now()}`)
      })

      beforeEach(() => authenticate(process.env.TEST_API_KEY))
      afterEach(() => authenticate(process.env.TEST_API_KEY))

      afterAll(async () => {
        authenticate(process.env.TEST_API_KEY)
        if (dataset) await deletePublishedDatasetViaApi(dataset.persistentId)
        await deleteCollectionViaApi(alias)
      })

      test('selects archived metadata and rejects a deaccessioned version', async () => {
        const lifecycleDataset = await createDataset.execute(
          TestConstants.TEST_NEW_DATASET_DTO,
          alias
        )
        try {
          await uploadFileViaApi(lifecycleDataset.numericId, originalLabel)
          const lifecycleFileId = (await getDatasetFiles.execute(lifecycleDataset.numericId))
            .files[0].id
          await publishDataset.execute(lifecycleDataset.numericId, VersionUpdateType.MAJOR)
          await waitForNoLocks(lifecycleDataset.numericId)
          await updateFileMetadata.execute(lifecycleFileId, { label: draftLabel })
          await publishDataset.execute(lifecycleDataset.numericId, VersionUpdateType.MINOR)
          await waitForNoLocks(lifecycleDataset.numericId)
          expect(
            await sut.getFileCitationByFormat(lifecycleFileId, FileCitationFormat.ENDNOTE, '1.0')
          ).toContain(`<custom1>${originalLabel}</custom1>`)
          await deaccessionDataset.execute(lifecycleDataset.numericId, '1.0', {
            deaccessionReason: 'Test version-specific citations'
          })
          await expect(
            sut.getFileCitationByFormat(lifecycleFileId, FileCitationFormat.ENDNOTE, '1.0')
          ).rejects.toThrow('[400] Dataset version not found: 1.0')
        } finally {
          await deletePublishedDatasetViaApi(lifecycleDataset.persistentId)
        }
      })

      test.each([
        { state: 'restricted', restricted: true, embargoed: false },
        { state: 'embargoed', restricted: false, embargoed: true },
        { state: 'embargoed and restricted', restricted: true, embargoed: true }
      ])('requires file access for $state file citations', async ({ restricted, embargoed }) => {
        const embargoSetting = '/admin/settings/:MaxEmbargoDurationInMonths'
        let originalEmbargoDuration: number | undefined
        let embargoSettingChanged = false
        const restrictedDataset = await createDataset.execute(
          TestConstants.TEST_NEW_DATASET_DTO,
          alias
        )
        try {
          await uploadFileViaApi(restrictedDataset.numericId, originalLabel)
          const restrictedFileId = (await getDatasetFiles.execute(restrictedDataset.numericId))
            .files[0].id
          if (restricted) {
            await restrictFile.execute(restrictedFileId, {
              restrict: true,
              enableAccessRequest: true
            })
          }
          if (embargoed) {
            try {
              originalEmbargoDuration = await getMaxEmbargoDurationInMonths.execute()
            } catch (error) {
              if (!(error instanceof ReadError) || !error.message.includes('[404]')) throw error
            }
            await sut.doPut(embargoSetting, '1')
            embargoSettingChanged = true
            const dateAvailable = new Date()
            dateAvailable.setUTCDate(dateAvailable.getUTCDate() + 7)
            // No public SDK use case currently sets file embargoes.
            await sut.doPost(
              `/datasets/${restrictedDataset.numericId}/files/actions/:set-embargo`,
              {
                fileIds: [restrictedFileId],
                dateAvailable: dateAvailable.toISOString().slice(0, 10),
                reason: 'Test version-specific citations'
              }
            )
          }
          await publishDataset.execute(restrictedDataset.numericId, VersionUpdateType.MAJOR)
          await waitForNoLocks(restrictedDataset.numericId)
          expect(
            await sut.getFileCitationByFormat(restrictedFileId, FileCitationFormat.ENDNOTE, '1.0')
          ).toContain(`<custom1>${originalLabel}</custom1>`)
          authenticate(otherUserKey)
          await expect(
            sut.getFileCitationByFormat(restrictedFileId, FileCitationFormat.ENDNOTE, '1.0')
          ).rejects.toThrow(/\[403\]/)
        } finally {
          authenticate(process.env.TEST_API_KEY)
          try {
            await deletePublishedDatasetViaApi(restrictedDataset.persistentId)
          } finally {
            if (embargoSettingChanged) {
              if (originalEmbargoDuration === undefined) {
                await sut.doDelete(embargoSetting)
              } else {
                await sut.doPut(embargoSetting, String(originalEmbargoDuration))
              }
            }
          }
        }
      })

      describe.each(['numeric', 'persistent'])('%s identifier', (identifierType) => {
        let identifier: number | string
        beforeEach(() => {
          identifier = identifierType === 'numeric' ? fileId : persistentId
        })

        test.each([
          ['1.0', originalLabel],
          [DatasetNotNumberedVersion.LATEST_PUBLISHED, originalLabel],
          [DatasetNotNumberedVersion.DRAFT, draftLabel],
          [DatasetNotNumberedVersion.LATEST, draftLabel]
        ])('selects metadata for %s with authorized credentials', async (version, label) => {
          const citation = await sut.getFileCitationByFormat(
            identifier,
            FileCitationFormat.ENDNOTE,
            version
          )
          expect(citation).toContain(`<custom1>${label}</custom1>`)
        })

        test.each([
          '1.0',
          DatasetNotNumberedVersion.LATEST_PUBLISHED,
          DatasetNotNumberedVersion.LATEST
        ])('returns published metadata anonymously for %s', async (version) => {
          authenticate()
          const citation = await sut.getFileCitationByFormat(
            identifier,
            FileCitationFormat.ENDNOTE,
            version
          )
          expect(citation).toContain(`<custom1>${originalLabel}</custom1>`)
        })

        test('rejects anonymous access to a draft', async () => {
          authenticate()
          await expect(
            sut.getFileCitationByFormat(identifier, FileCitationFormat.ENDNOTE, ':draft')
          ).rejects.toThrow(/\[401\]/)
        })

        test('rejects a real user without draft permissions', async () => {
          authenticate(otherUserKey)
          await expect(
            sut.getFileCitationByFormat(identifier, FileCitationFormat.ENDNOTE, ':draft')
          ).rejects.toThrow(
            /\[401\] (User @citationReader\d+ is not permitted to perform requested action|The requested action is not permitted\.)/
          )
        })

        test.each(['666.0', 'invalid'])('rejects invalid dataset version %s', async (version) => {
          await expect(
            sut.getFileCitationByFormat(identifier, FileCitationFormat.ENDNOTE, version)
          ).rejects.toThrow(/\[400\]/)
        })
      })
    })

    test('should return EndNote citation as XML', async () => {
      const citation = await sut.getFileCitationByFormat(testFileId, FileCitationFormat.ENDNOTE)

      expect(typeof citation).toBe('string')
      expect(citation.trimStart()).toMatch(/^<\?xml/)
    })

    test('should return RIS citation as plain text', async () => {
      const citation = await sut.getFileCitationByFormat(testFileId, FileCitationFormat.RIS)

      expect(typeof citation).toBe('string')
      // RIS records use TY (type) and ER (end of record) tags
      expect(citation).toMatch(/TY\s+-/)
      expect(citation).toMatch(/ER\s+-/)
    })

    test('should return BibTeX citation as plain text', async () => {
      const citation = await sut.getFileCitationByFormat(testFileId, FileCitationFormat.BIBTEX)

      expect(typeof citation).toBe('string')
      // BibTeX entries start with @<entry-type>{
      expect(citation.trimStart()).toMatch(/^@\w+\{/)
    })

    test('should return BibTeX citation when file is requested by persistent id', async () => {
      expect(testFilePersistentId).toBeTruthy()

      const citation = await sut.getFileCitationByFormat(
        testFilePersistentId,
        FileCitationFormat.BIBTEX
      )

      expect(typeof citation).toBe('string')
      // BibTeX entries start with @<entry-type>{
      expect(citation.trimStart()).toMatch(/^@\w+\{/)
    })

    test('should return CSL citation as JSON', async () => {
      const citation = await sut.getFileCitationByFormat(testFileId, FileCitationFormat.CSL)

      expect(typeof citation).toBe('string')
      const parsed = JSON.parse(citation)
      expect(typeof parsed).toBe('object')
      expect(parsed).not.toBeNull()
    })

    test('should return Internal citation as HTML', async () => {
      const citation = await sut.getFileCitationByFormat(testFileId, FileCitationFormat.INTERNAL)

      expect(typeof citation).toBe('string')
      // Internal HTML format includes anchor tags linking to the dataset
      expect(citation).toMatch(/<a\s+href=/i)
    })

    test('should return error when file does not exist', async () => {
      await expect(
        sut.getFileCitationByFormat(nonExistentFiledId, FileCitationFormat.BIBTEX)
      ).rejects.toThrow(ReadError)
    })
  })

  describe('getFileUploadDestination', () => {
    const testCollectionAlias = 'getFileUploadDestinationsTestCollection'
    let testDataset2Ids: CreatedDatasetIdentifiers

    const expectedUrlFragment = '/mybucket/'
    const expectedStorageIdFragment = 'localstack1://mybucket:'

    let singlepartFile: File
    let multipartFile: File

    beforeAll(async () => {
      await createCollectionViaApi(testCollectionAlias)
      await setStorageDriverViaApi(testCollectionAlias, 'LocalStack')
      testDataset2Ids = await createDataset.execute(
        TestConstants.TEST_NEW_DATASET_DTO,
        testCollectionAlias
      )
      singlepartFile = await createSinglepartFileBlob()
      multipartFile = await createMultipartFileBlob()
    })

    afterAll(async () => {
      await deleteUnpublishedDatasetViaApi(testDataset2Ids.numericId)
      await deleteCollectionViaApi(testCollectionAlias)
    })

    test('should return upload destination when dataset exists and the file does not require multipart download', async () => {
      const actualFileDestination = await sut.getFileUploadDestination(
        testDataset2Ids.numericId,
        singlepartFile
      )
      expect(actualFileDestination.urls.length).toBe(1)
      expect(actualFileDestination.urls[0]).toContain(expectedUrlFragment)
      expect(actualFileDestination.partSize).not.toBeUndefined()
      expect(actualFileDestination.storageId).toContain(expectedStorageIdFragment)
    })

    test('should return upload destination when dataset exists and the file requires multipart download', async () => {
      const actualFileDestination = await sut.getFileUploadDestination(
        testDataset2Ids.numericId,
        multipartFile
      )
      expect(actualFileDestination.urls.length).toBeGreaterThan(1)
      expect(actualFileDestination.urls[0]).toContain(expectedUrlFragment)
      expect(actualFileDestination.partSize).not.toBeUndefined()
      expect(actualFileDestination.storageId).toContain(expectedStorageIdFragment)
      expect(actualFileDestination.urls[0]).not.toEqual(actualFileDestination.urls[1])
    })

    test('should return error when dataset does not exist', async () => {
      const nonExistentDatasetId = 400000
      const errorExpected = new ReadError(
        `[404] Dataset with ID ${nonExistentDatasetId} not found.`
      )

      await expect(
        sut.getFileUploadDestination(nonExistentDatasetId, singlepartFile)
      ).rejects.toThrow(errorExpected)
    })

    test('should return error when direct upload is not configured in the dataset', async () => {
      const errorExpected = new ReadError(
        `[404] Direct upload not supported for files in this dataset: ${testDatasetIds.numericId}`
      )

      await expect(
        sut.getFileUploadDestination(testDatasetIds.numericId, singlepartFile)
      ).rejects.toThrow(errorExpected)
    })
  })

  describe('updateFileMetadata', () => {
    test('should update file metadata when file exists', async () => {
      const testFileMetadata = {
        description: 'My description test.',
        categories: ['Data'],
        label: 'myfile.txt',
        directoryLabel: 'mydir',
        restrict: false
      }

      const actual = await sut.updateFileMetadata(testFileId, testFileMetadata)

      expect(actual).toBeUndefined()

      const fileInfo: FileModel = (await sut.getFile(
        testFileId,
        DatasetNotNumberedVersion.LATEST,
        false,
        false
      )) as FileModel

      expect(fileInfo.description).toBe(testFileMetadata.description)
      expect(fileInfo.categories).toEqual(testFileMetadata.categories)
      expect(fileInfo.name).toBe(testFileMetadata.label)
      expect(fileInfo.directoryLabel).toBe(testFileMetadata.directoryLabel)
      expect(fileInfo.restricted).toBe(testFileMetadata.restrict)
    })

    test('should return error when file does not exist', async () => {
      const testFileMetadata = {
        description: 'My description test.',
        categories: ['Data'],
        restrict: false
      }
      const errorExpected = new WriteError(`[400] Error attempting get the requested data file.`)

      await expect(sut.updateFileMetadata(nonExistentFiledId, testFileMetadata)).rejects.toThrow(
        errorExpected
      )
    })

    test('should throw error when using outdated sourceLastUpdateTime', async () => {
      const newDatasetIds = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO)
      await uploadFileViaApi(newDatasetIds.numericId, testTextFile1Name)
      const filesSubset = await sut.getDatasetFiles(
        newDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const fileId = filesSubset.files[0].id

      await registerFileViaApi(fileId)

      // Fetch file to obtain initial lastUpdateTime from returned model including dataset version
      const fileInfo: FileModel = (await sut.getFile(
        fileId,
        DatasetNotNumberedVersion.LATEST,
        false,
        false
      )) as FileModel

      const lastUpdateTimeOne = fileInfo.lastUpdateTime

      // Wait for 2 seconds
      await new Promise((resolve) => setTimeout(resolve, 2_000))

      // First update using correct lastUpdateTime should succeed
      await sut.updateFileMetadata(fileId, { description: 'First update desc.' }, lastUpdateTimeOne)

      // Refetch to get new lastUpdateTime
      const fileInfoAfterFirstUpdate: FileModel = (await sut.getFile(
        fileId,
        DatasetNotNumberedVersion.LATEST,
        false,
        false
      )) as FileModel

      const lastUpdateTimeTwo = fileInfoAfterFirstUpdate.lastUpdateTime

      expect(lastUpdateTimeTwo).not.toBe(lastUpdateTimeOne)

      // Wait for 2 seconds
      await new Promise((resolve) => setTimeout(resolve, 2_000))

      // Second update using stale lastUpdateTimeOne should fail
      const expectedError = new WriteError(
        `[400] Internal version timestamp ${lastUpdateTimeOne} is outdated`
      )
      await expect(
        sut.updateFileMetadata(fileId, { description: 'Second update attempt.' }, lastUpdateTimeOne)
      ).rejects.toThrow(expectedError)

      await deletePublishedDatasetViaApi(newDatasetIds.persistentId)
    })
  })

  describe('updateFileTabularTags', () => {
    test('should add a new file tabularTags', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        testDatasetIds.persistentId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const tabularDatasetId = datasetFiles.files[3].id
      const tag = ['Survey']

      const actual = await sut.updateFileTabularTags(tabularDatasetId, tag)

      expect(actual).toBeUndefined()
    })

    test('should replace file tabular Tags to new', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        testDatasetIds.persistentId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const tabularDatasetId = datasetFiles.files[3].id
      const tag = ['Survey']

      const actual = await sut.updateFileTabularTags(tabularDatasetId, tag, true)

      expect(actual).toBeUndefined()
    })

    test('should return error when file does not exist', async () => {
      const tag = ['Data']

      const errorExpected = new WriteError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.updateFileCategories(nonExistentFiledId, tag, false)).rejects.toThrow(
        errorExpected
      )
    })
  })

  describe('updateFileCategories', () => {
    test('should update file categories when file exists', async () => {
      const categories = ['Data']

      const actual = await sut.updateFileCategories(testFileId, categories)

      expect(actual).toBeUndefined()
    })

    test('should replace file categories when file exists', async () => {
      const categories = ['Data']

      const actual = await sut.updateFileCategories(testFileId, categories, true)

      expect(actual).toBeUndefined()
    })

    test('should return error when file does not exist', async () => {
      const categories = ['Data']

      const errorExpected = new WriteError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.updateFileCategories(nonExistentFiledId, categories, false)).rejects.toThrow(
        errorExpected
      )
    })
  })

  describe('getFileVersionSummaries', () => {
    let fileTestDatasetIds: CreatedDatasetIdentifiers
    const testTextFile1Name = 'test-file-1.txt'

    beforeEach(async () => {
      try {
        fileTestDatasetIds = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO)
      } catch (error) {
        throw new Error('Tests beforeEach(): Error while creating test dataset')
      }
      await uploadFileViaApi(fileTestDatasetIds.numericId, testTextFile1Name).catch(() => {
        throw new Error(`Tests beforeEach(): Error while uploading file ${testTextFile1Name}`)
      })
    })

    test('should return file version summaries when file draft exists', async () => {
      const currentTestFilesSubset = await sut.getDatasetFiles(
        fileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = currentTestFilesSubset.files[0]
      const actual = await sut.getFileVersionSummaries(testFile.id)

      const fileSummmaries: FileVersionSummaryInfo = {
        datasetVersion: 'DRAFT',
        versionState: DatasetVersionState.DRAFT,
        contributors: 'Dataverse Admin',
        datafileId: testFile.id,
        persistentId: testFile.persistentId,
        publishedDate: '',
        versionNote: undefined,
        fileDifferenceSummary: { file: 'Added' }
      }

      expect(actual.summaries).toHaveLength(1)
      expect(actual.totalCount).toBe(1)
      expect(actual.summaries[0]).toEqual(fileSummmaries)
      deleteUnpublishedDatasetViaApi(fileTestDatasetIds.numericId)
    })

    test('should return file version summaries when dataset is deaccessioned', async () => {
      await publishDatasetViaApi(fileTestDatasetIds.numericId).catch(() => {
        throw new Error('Error while publishing test Dataset')
      })

      await waitForNoLocks(fileTestDatasetIds.numericId, 10).catch(() => {
        throw new Error('Error while waiting for no locks')
      })

      const datasetFiles = await sut.getDatasetFiles(
        fileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = datasetFiles.files[0]
      const publishedFileVersionSummariesActual = await sut.getFileVersionSummaries(testFile.id)

      const publishedFileVersionSummmaries: FileVersionSummaryInfo = {
        datasetVersion: '1.0',
        publishedDate: publishedFileVersionSummariesActual.summaries[0].publishedDate,
        versionState: DatasetVersionState.RELEASED,
        contributors: 'Dataverse Admin',
        datafileId: testFile.id,
        persistentId: testFile.persistentId,
        fileDifferenceSummary: { file: 'Added' }
      }

      expect(publishedFileVersionSummariesActual.summaries).toHaveLength(1)
      expect(publishedFileVersionSummariesActual.totalCount).toBe(1)
      expect(publishedFileVersionSummariesActual.summaries[0]).toEqual(
        publishedFileVersionSummmaries
      )

      await deaccessionDatasetViaApi(fileTestDatasetIds.numericId, '1.0').catch(() => {
        throw new Error('Error while deaccessioning test Dataset')
      })

      const actual = await sut.getFileVersionSummaries(testFile.id)

      const fileSummmaries: FileVersionSummaryInfo = {
        datasetVersion: '1.0',
        publishedDate: publishedFileVersionSummariesActual.summaries[0].publishedDate,
        versionState: DatasetVersionState.DEACCESSIONED,
        contributors: 'Dataverse Admin',
        datafileId: testFile.id,
        persistentId: testFile.persistentId,
        fileDifferenceSummary: {
          deaccessionedReason: 'Test reason.',
          file: 'Added'
        }
      }

      expect(actual.summaries).toHaveLength(1)
      expect(actual.totalCount).toBe(1)
      expect(actual.summaries[0]).toEqual(fileSummmaries)
      deletePublishedDatasetViaApi(fileTestDatasetIds.persistentId)
    })

    test('should return file version summaries when file is updated', async () => {
      await publishDatasetViaApi(fileTestDatasetIds.numericId).catch(() => {
        throw new Error('Error while publishing test Dataset')
      })

      await waitForNoLocks(fileTestDatasetIds.numericId, 10).catch(() => {
        throw new Error('Error while waiting for no locks')
      })

      const datasetFiles = await sut.getDatasetFiles(
        fileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const testFile = datasetFiles.files[0]
      const actual = await sut.getFileVersionSummaries(testFile.id)

      expect(actual.summaries).toHaveLength(1)
      expect(actual.totalCount).toBe(1)

      await sut.updateFileMetadata(testFile.id, {
        description: 'My description test.',
        categories: ['Data', 'Test'],
        label: 'myfile.txt',
        directoryLabel: 'mydir',
        restrict: true
      })
      const updatedFileVersionSummariesActual = await sut.getFileVersionSummaries(testFile.id)
      const updatedFileVersionSummaries: FileVersionSummaryInfo = {
        datasetVersion: 'DRAFT',
        versionState: DatasetVersionState.DRAFT,
        contributors: 'Dataverse Admin',
        datafileId: testFile.id,
        persistentId: testFile.persistentId,
        publishedDate: '',
        versionNote: undefined,
        fileDifferenceSummary: {
          fileMetadata: [
            {
              name: 'File Name',
              action: 'Changed'
            },
            {
              name: 'Description',
              action: 'Changed'
            }
          ],
          fileTags: {
            Added: 2
          },
          fileAccess: 'Restricted'
        }
      }

      expect(updatedFileVersionSummariesActual.summaries).toHaveLength(2)
      expect(updatedFileVersionSummariesActual.totalCount).toBe(2)
      expect(updatedFileVersionSummariesActual.summaries[0]).toEqual(updatedFileVersionSummaries)
      deletePublishedDatasetViaApi(fileTestDatasetIds.persistentId)
    })

    test('should return file version summaries with pagination', async () => {
      // Create a new dataset and upload a file
      const paginationTestDatasetIds = await createDataset.execute(
        TestConstants.TEST_NEW_DATASET_DTO
      )
      await uploadFileViaApi(paginationTestDatasetIds.numericId, testTextFile1Name)

      // Publish initial version (creates version 1.0)
      await publishDatasetViaApi(paginationTestDatasetIds.numericId)
      await waitForNoLocks(paginationTestDatasetIds.numericId, 10)

      // Get the file ID
      const datasetFiles = await sut.getDatasetFiles(
        paginationTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      const paginationTestFile = datasetFiles.files[0]

      for (let i = 1; i <= 21; i++) {
        await sut.updateFileMetadata(paginationTestFile.id, {
          description: `File description update ${i}`,
          label: `updated-file-${i}.txt`
        })

        await publishDatasetViaApi(paginationTestDatasetIds.numericId)
        await waitForNoLocks(paginationTestDatasetIds.numericId, 10)
      }

      const firstPage = await sut.getFileVersionSummaries(paginationTestFile.id, 5, 0)

      expect(firstPage.summaries.length).toBe(5)
      expect(firstPage.totalCount).toBe(22)
      expect(firstPage.summaries[0].datasetVersion).toBe('22.0')
      expect(firstPage.summaries[4].datasetVersion).toBe('18.0')

      const secondPage = await sut.getFileVersionSummaries(paginationTestFile.id, 5, 5)
      expect(secondPage.summaries.length).toBe(5)
      expect(secondPage.totalCount).toBe(22)
      expect(secondPage.summaries[0].datasetVersion).toBe('17.0')
      expect(secondPage.summaries[4].datasetVersion).toBe('13.0')

      const thirdPage = await sut.getFileVersionSummaries(paginationTestFile.id, 5, 10)
      expect(thirdPage.summaries.length).toBe(5)
      expect(thirdPage.totalCount).toBe(22)
      expect(thirdPage.summaries[0].datasetVersion).toBe('12.0')
      expect(thirdPage.summaries[4].datasetVersion).toBe('8.0')

      const allVersions = await sut.getFileVersionSummaries(paginationTestFile.id)
      expect(allVersions.summaries.length).toBe(22)
      expect(allVersions.totalCount).toBe(22)

      await deletePublishedDatasetViaApi(paginationTestDatasetIds.persistentId)
    }, 180000)

    test('should return error when file does not exist', async () => {
      const expectedError = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.getFileVersionSummaries(nonExistentFiledId)).rejects.toThrow(expectedError)
    })
  })

  describe('deleteFile', () => {
    let deleFileTestDatasetIds: CreatedDatasetIdentifiers
    const testTextFile1Name = 'test-file-1.txt'

    beforeEach(async () => {
      try {
        deleFileTestDatasetIds = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO)
      } catch (error) {
        throw new Error('Tests beforeEach(): Error while creating test dataset')
      }
      await uploadFileViaApi(deleFileTestDatasetIds.numericId, testTextFile1Name).catch(() => {
        throw new Error(`Tests beforeEach(): Error while uploading file ${testTextFile1Name}`)
      })
    })

    test('should successfully delete a file', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        deleFileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      await sut.deleteFile(datasetFiles.files[0].id)

      const datasetFileCounts = await sut.getDatasetFileCounts(
        deleFileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false
      )
      expect(datasetFileCounts.total).toEqual(0)

      await deleteUnpublishedDatasetViaApi(deleFileTestDatasetIds.numericId)
    })

    test('should delete a file from the draft dataset but not from the published dataset', async () => {
      await publishDatasetViaApi(deleFileTestDatasetIds.numericId).catch(() => {
        throw new Error('Error while publishing test Dataset')
      })

      await waitForNoLocks(deleFileTestDatasetIds.numericId, 10).catch(() => {
        throw new Error('Error while waiting for no locks')
      })

      const datasetFiles = await sut.getDatasetFiles(
        deleFileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      await sut.deleteFile(datasetFiles.files[0].id)

      const datasetFileCounts = await sut.getDatasetFileCounts(
        deleFileTestDatasetIds.numericId,
        DatasetNotNumberedVersion.DRAFT,
        false
      )

      expect(datasetFileCounts.total).toEqual(0)

      const publishedDatasetFileCounts = await sut.getDatasetFileCounts(
        deleFileTestDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST_PUBLISHED,
        false
      )

      expect(publishedDatasetFileCounts.total).toBeGreaterThan(0)

      await deletePublishedDatasetViaApi(deleFileTestDatasetIds.persistentId).catch(() => {
        throw new Error('Error while deleting published test Dataset')
      })
    })

    test('should return error when file does not exist', async () => {
      const expectedError = new WriteError(`[404] File with ID ${nonExistentFiledId} not found.`)

      await expect(sut.deleteFile(nonExistentFiledId)).rejects.toThrow(expectedError)
    })
  })

  describe('isFileDeleted', () => {
    const testTextFile1Name = 'test-file-1.txt'
    const testTextFile2Name = 'test-file-2.txt'
    const testCollectionAlias = 'isFileDeletedTestCollection'

    let deleFileTestDatasetIds: CreatedDatasetIdentifiers
    let fileId: number
    let singlepartFile: File

    const createTestFileUploadDestination = async (file: File, datasetId: number) => {
      const destination = await sut.getFileUploadDestination(datasetId, file)
      destination.urls = destination.urls.map((url) => url.replace('localstack', 'localhost'))
      return destination
    }

    const calculateBlobChecksum = (blob: Buffer): string => {
      return crypto.createHash('md5').update(blob).digest('hex')
    }

    beforeAll(async () => {
      await createCollectionViaApi(testCollectionAlias)
      await setStorageDriverViaApi(testCollectionAlias, 'LocalStack')
      await publishCollectionViaApi(testCollectionAlias)

      deleFileTestDatasetIds = await createDataset.execute(
        TestConstants.TEST_NEW_DATASET_DTO,
        testCollectionAlias
      )

      singlepartFile = await createSinglepartFileBlob()

      await uploadFileViaApi(deleFileTestDatasetIds.numericId, testTextFile1Name)

      const datasetFiles = await sut.getDatasetFiles(
        deleFileTestDatasetIds.numericId,
        latestDatasetVersionId,
        false,
        FileOrderCriteria.NAME_AZ
      )
      fileId = datasetFiles.files[0].id
    })

    describe('Basic deletion scenarios', () => {
      test('should return False if a file has not been deleted', async () => {
        const hasBeenDeleted = await sut.isFileDeleted(fileId)
        expect(hasBeenDeleted).toBe(false)
      })

      test('should return error if the dataset is unpublished and the file has been deleted', async () => {
        await sut.deleteFile(fileId)

        const expectedError = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)
        await expect(sut.isFileDeleted(nonExistentFiledId)).rejects.toThrow(expectedError)
      })

      test('should return correctly when the file has or has not been deleted, in a published dataset', async () => {
        await uploadFileViaApi(deleFileTestDatasetIds.numericId, testTextFile1Name)
        await publishDatasetViaApi(deleFileTestDatasetIds.numericId)
        await waitForNoLocks(deleFileTestDatasetIds.numericId, 10)

        const datasetFiles = await sut.getDatasetFiles(
          deleFileTestDatasetIds.numericId,
          latestDatasetVersionId,
          false,
          FileOrderCriteria.NAME_AZ
        )
        fileId = datasetFiles.files[0].id

        const fileHasNotBeenDeleted = await sut.isFileDeleted(fileId)
        expect(fileHasNotBeenDeleted).toBe(false)

        await sut.deleteFile(fileId)

        const fileHasBeenDeleted = await sut.isFileDeleted(fileId)
        expect(fileHasBeenDeleted).toBe(true)
      })

      test('should return error when file does not exist', async () => {
        const expectedError = new ReadError(`[404] File with ID ${nonExistentFiledId} not found.`)
        await expect(sut.isFileDeleted(nonExistentFiledId)).rejects.toThrow(expectedError)
      })
    })

    describe('File replacement scenario', () => {
      test('should return True when file has been replaced', async () => {
        const directUploadSut = new DirectUploadClient(sut)
        const progressMock = jest.fn()
        const abortController = new AbortController()

        // Upload original file
        const originalBuffer = Buffer.from(await singlepartFile.arrayBuffer())
        const originalDestination = await createTestFileUploadDestination(
          singlepartFile,
          deleFileTestDatasetIds.numericId
        )

        const originalStorageId = await directUploadSut.uploadFile(
          deleFileTestDatasetIds.numericId,
          singlepartFile,
          progressMock,
          abortController,
          originalDestination
        )

        const originalUploadedFileDTO = {
          fileName: singlepartFile.name,
          storageId: originalStorageId,
          checksumType: 'md5',
          checksumValue: calculateBlobChecksum(originalBuffer),
          mimeType: singlepartFile.type
        }

        await sut.addUploadedFilesToDataset(deleFileTestDatasetIds.numericId, [
          originalUploadedFileDTO
        ])

        const originalFileId = (
          await sut.getDatasetFiles(
            deleFileTestDatasetIds.numericId,
            DatasetNotNumberedVersion.LATEST,
            true,
            FileOrderCriteria.NAME_AZ
          )
        ).files[0].id

        // Create and upload replacement file
        const newFileBlob = await createSinglepartFileBlob(testTextFile2Name, 2000)
        const newBuffer = Buffer.from(await newFileBlob.arrayBuffer())
        const newDestination = await createTestFileUploadDestination(
          newFileBlob,
          deleFileTestDatasetIds.numericId
        )

        const newStorageId = await directUploadSut.uploadFile(
          deleFileTestDatasetIds.numericId,
          newFileBlob,
          progressMock,
          abortController,
          newDestination
        )

        const newUploadedFileDTO = {
          fileName: newFileBlob.name,
          storageId: newStorageId,
          checksumType: 'md5',
          checksumValue: calculateBlobChecksum(newBuffer),
          mimeType: newFileBlob.type
        }

        await publishDatasetViaApi(deleFileTestDatasetIds.numericId)
        await waitForNoLocks(deleFileTestDatasetIds.numericId, 10)

        await sut.replaceFile(originalFileId, newUploadedFileDTO)

        const isDeleted = await sut.isFileDeleted(originalFileId)
        expect(isDeleted).toBe(true)

        await deletePublishedDatasetViaApi(deleFileTestDatasetIds.persistentId)
        await deleteCollectionViaApi(testCollectionAlias)
      })
    })
  })

  describe('restrictFile', () => {
    let restrictFileDatasetIds: CreatedDatasetIdentifiers
    const testTextFile1Name = 'test-file-1.txt'
    const restrictFileDTO: RestrictFileDTO = {
      restrict: true,
      enableAccessRequest: true,
      termsOfAccess: 'This file is restricted for testing purposes'
    }

    const unrestrictFileDTO: RestrictFileDTO = { restrict: false }

    const setFileToRestricted = async (fileId: number) => {
      await sut.restrictFile(fileId, restrictFileDTO)
    }

    const setFileToUnrestricted = async (fileId: number) => {
      await sut.restrictFile(fileId, unrestrictFileDTO)
    }

    beforeEach(async () => {
      try {
        restrictFileDatasetIds = await createDataset.execute(TestConstants.TEST_NEW_DATASET_DTO)
      } catch (error) {
        throw new Error('Tests beforeEach(): Error while creating test dataset')
      }
      await uploadFileViaApi(restrictFileDatasetIds.numericId, testTextFile1Name).catch(() => {
        throw new Error(`Tests beforeEach(): Error while uploading file ${testTextFile1Name}`)
      })
    })

    test('should successfully restrict a file enabling access request', async () => {
      await publishDatasetViaApi(restrictFileDatasetIds.numericId).catch(() => {
        throw new Error('Error while publishing test Dataset')
      })

      await waitForNoLocks(restrictFileDatasetIds.numericId, 10).catch(() => {
        throw new Error('Error while waiting for no locks')
      })

      const datasetFiles = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      expect(datasetFiles.files[0].restricted).toEqual(false)

      await setFileToRestricted(datasetFiles.files[0].id)

      const datasetFilesAfterRestrict = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      expect(datasetFilesAfterRestrict.files[0].restricted).toEqual(restrictFileDTO.restrict)

      const dataset = await sutDataset.getDataset(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        false
      )
      expect(datasetFilesAfterRestrict.files[0].fileAccessRequest).toEqual(
        restrictFileDTO.enableAccessRequest
      )
      expect(dataset.termsOfUse.termsOfAccess.termsOfAccessForRestrictedFiles).toEqual(
        restrictFileDTO.termsOfAccess
      )

      await deletePublishedDatasetViaApi(restrictFileDatasetIds.persistentId)
    })

    test('should successfully unrestrict a file', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      expect(datasetFiles.files[0].restricted).toEqual(false)

      await setFileToRestricted(datasetFiles.files[0].id)

      const datasetFilesAfterRestrict = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      expect(datasetFilesAfterRestrict.files[0].restricted).toEqual(true)

      await setFileToUnrestricted(datasetFiles.files[0].id)

      const datasetFilesAfterUnrestrict = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      expect(datasetFilesAfterUnrestrict.files[0].restricted).toEqual(false)

      await deleteUnpublishedDatasetViaApi(restrictFileDatasetIds.numericId)
    })

    test('should return error when file was already restricted', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      await setFileToRestricted(datasetFiles.files[0].id)

      const expectedError = new RegExp(
        `\\[400\\] (Problem trying to update restriction status on ${testTextFile1Name}: File ${testTextFile1Name} is already restricted|Unable to update file restriction settings\\.)`
      )

      await expect(setFileToRestricted(datasetFiles.files[0].id)).rejects.toThrow(expectedError)

      // Unrestrict the file Just in case to avoid conflicts with other tests
      await setFileToUnrestricted(datasetFiles.files[0].id)

      await deleteUnpublishedDatasetViaApi(restrictFileDatasetIds.numericId)
    })

    test('should return error when files was already unrestricted', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      const expectedError = new RegExp(
        `\\[400\\] (Problem trying to update restriction status on ${testTextFile1Name}: File ${testTextFile1Name} is already unrestricted|Unable to update file restriction settings\\.)`
      )

      await expect(setFileToUnrestricted(datasetFiles.files[0].id)).rejects.toThrow(expectedError)

      await deleteUnpublishedDatasetViaApi(restrictFileDatasetIds.numericId)
    })

    test('should return error when file does not exist', async () => {
      const expectedError = new WriteError(
        `[400] Could not find datafile with id ${nonExistentFiledId}`
      )

      await expect(setFileToRestricted(nonExistentFiledId)).rejects.toThrow(expectedError)

      await deleteUnpublishedDatasetViaApi(restrictFileDatasetIds.numericId)
    })

    test('should return error when the terms of use is empty while enableAccess is false', async () => {
      const datasetFiles = await sut.getDatasetFiles(
        restrictFileDatasetIds.numericId,
        DatasetNotNumberedVersion.LATEST,
        false,
        FileOrderCriteria.NAME_AZ
      )

      const errorExpected = new WriteError(
        `[409] Terms of Use and Access are invalid. You must enable request access or add terms of access in datasets with restricted files.`
      )

      await expect(
        sut.restrictFile(datasetFiles.files[0].id, {
          restrict: true,
          enableAccessRequest: false
        })
      ).rejects.toThrow(errorExpected)

      await deleteUnpublishedDatasetViaApi(restrictFileDatasetIds.numericId)
    })
  })
})
