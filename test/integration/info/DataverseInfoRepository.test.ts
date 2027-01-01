import { DataverseInfoRepository } from '../../../src/info/infra/repositories/DataverseInfoRepository'
import {
  ApiConfig,
  DataverseApiAuthMechanism
} from '../../../src/core/infra/repositories/ApiConfig'
import { TestConstants } from '../../testHelpers/TestConstants'
import {
  deleteApplicationTermsOfUseViaApi,
  setApplicationTermsOfUseViaApi,
  setDatasetPublishPopupCustomTextViaApi,
  setMaxEmbargoDurationInMonthsViaApi,
  setPublishDatasetDisclaimerTextViaApi
} from '../../testHelpers/info/infoHelper'
import { ReadError } from '../../../src/core/domain/repositories/ReadError'

describe('DataverseInfoRepository', () => {
  const sut: DataverseInfoRepository = new DataverseInfoRepository()

  beforeAll(async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      process.env.TEST_API_KEY
    )
  })

  describe('getDataverseVersion', () => {
    test('should return Dataverse version', async () => {
      const actual = await sut.getDataverseVersion()
      expect(typeof actual.number).toBe('string')
    })
  })

  describe('getTotalDownloadCount', () => {
    test('returns a nonnegative integer for the installation', async () => {
      const total = await sut.getTotalDownloadCount()
      expect(Number.isInteger(total)).toBe(true)
      expect(total).toBeGreaterThanOrEqual(0)
    })

    test('a missing collection returns 404 instead of the installation total', async () => {
      await expect(sut.getTotalDownloadCount('missing-download-metrics-528')).rejects.toThrow(
        /\[404\]/
      )
    })
  })

  describe('getZipDownloadLimit', () => {
    test('should return zip download limit', async () => {
      const actual = await sut.getZipDownloadLimit()
      expect(typeof actual).toBe('number')
    })
  })

  describe('getMaxEmbargoDurationInMonths', () => {
    test('should return error when the setting does not exist', async () => {
      const errorExpected: ReadError = new ReadError(
        '[404] Setting :MaxEmbargoDurationInMonths not found'
      )

      await expect(sut.getMaxEmbargoDurationInMonths()).rejects.toThrow(errorExpected)
    })

    test('should return duration when the setting exists', async () => {
      const testMaxEmbargoDurationInMonths = 12
      await setMaxEmbargoDurationInMonthsViaApi(testMaxEmbargoDurationInMonths)
      const actual = await sut.getMaxEmbargoDurationInMonths()

      expect(actual).toBe(testMaxEmbargoDurationInMonths)
    })
  })
  describe('getPublishDatasetDisclaimerText', () => {
    test('should return error when the setting does not exist', async () => {
      const errorExpected: ReadError = new ReadError(
        '[404] Setting :PublishDatasetDisclaimerText not found'
      )

      await expect(sut.getPublishDatasetDisclaimerText()).rejects.toThrow(errorExpected)
    })

    test('should return text when the setting exists', async () => {
      const testPublishDatasetDisclaimerText = 'please read and accept'
      await setPublishDatasetDisclaimerTextViaApi(testPublishDatasetDisclaimerText)
      const actual = await sut.getPublishDatasetDisclaimerText()

      expect(actual).toBe(testPublishDatasetDisclaimerText)
    })
  })
  describe('getDatasetPublishPopupCustomText', () => {
    test('should return error when the setting does not exist', async () => {
      const errorExpected: ReadError = new ReadError(
        '[404] Setting :DatasetPublishPopupCustomText not found'
      )

      await expect(sut.getDatasetPublishPopupCustomText()).rejects.toThrow(errorExpected)
    })

    test('should return text when the setting exists', async () => {
      const testDatasetPublishPopupCustomText = 'custom publish popup text'
      await setDatasetPublishPopupCustomTextViaApi(testDatasetPublishPopupCustomText)
      const actual = await sut.getDatasetPublishPopupCustomText()

      expect(actual).toBe(testDatasetPublishPopupCustomText)
    })
  })
  describe('getApplicationTermsOfUse', () => {
    test('should return no terms message when terms are not set', async () => {
      const defaultNoTermsOfUseMessage =
        'There are no Terms of Use for this Dataverse installation.'
      const actual = await sut.getApplicationTermsOfUse()

      expect(actual).toBe(defaultNoTermsOfUseMessage)
    })

    test('should return terms when terms are set', async () => {
      const testTermsOfUse = 'Be excellent to each other.'
      await setApplicationTermsOfUseViaApi(testTermsOfUse)
      const actual = await sut.getApplicationTermsOfUse()

      expect(actual).toBe(testTermsOfUse)

      await deleteApplicationTermsOfUseViaApi()
    })
  })

  describe('getAvailableDatasetMetadataExportFormats', () => {
    test('should return available dataset metadata export formats', async () => {
      const actual = await sut.getAvailableDatasetMetadataExportFormats()

      expect(actual).toBeDefined()
    })
  })
})
