import {
  ApiConfig,
  createCollection,
  getTotalDownloadCount,
  publishCollection
} from '../../../src'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
import { TestConstants } from '../../testHelpers/TestConstants'
import {
  createCollectionDTO,
  deleteCollectionViaApi
} from '../../testHelpers/collections/collectionHelper'

describe('GetTotalDownloadCount', () => {
  test('reads the installation count and a newly published empty collection', async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      process.env.TEST_API_KEY
    )
    const collection = createCollectionDTO('test-total-download-count')
    await createCollection.execute(collection)

    try {
      await publishCollection.execute(collection.alias)
      const total = await getTotalDownloadCount.execute()
      expect(Number.isInteger(total)).toBe(true)
      expect(total).toBeGreaterThanOrEqual(0)
      await expect(getTotalDownloadCount.execute(collection.alias)).resolves.toBe(0)
    } finally {
      await deleteCollectionViaApi(collection.alias)
    }
  })
})
