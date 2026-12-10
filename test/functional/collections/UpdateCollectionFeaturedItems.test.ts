import axios from 'axios'
import {
  ApiConfig,
  FeaturedItemsDTO,
  createDataset,
  CreatedDatasetIdentifiers,
  getDatasetFiles,
  updateCollectionFeaturedItems,
  WriteError
} from '../../../src'
import { TestConstants } from '../../testHelpers/TestConstants'
import { DataverseApiAuthMechanism } from '../../../src/core/infra/repositories/ApiConfig'
import {
  createCollectionCustomFeaturedItemViaApi,
  createImageFile,
  deleteCollectionFeaturedItemViaApi
} from '../../testHelpers/collections/collectionFeaturedItemsHelper'
import {
  CONTENT_FIELD_WITH_ALL_TAGS,
  createCollectionViaApi,
  deleteCollectionViaApi,
  publishCollectionViaApi
} from '../../testHelpers/collections/collectionHelper'
import {
  CustomFeaturedItem,
  DvObjectFeaturedItem,
  FeaturedItemType
} from '../../../src/collections/domain/models/FeaturedItem'
import { uploadFileViaApi } from '../../testHelpers/files/filesHelper'
import { normalizeHtml } from '../../testHelpers/html/htmlNormalizer'
import {
  deletePublishedDatasetViaApi,
  publishDatasetViaApi,
  waitForNoLocks
} from '../../testHelpers/datasets/datasetHelper'

describe('execute', () => {
  const testCollectionAlias = 'updateCollectionFeaturedItemsTest'
  const featuredCollectionAlias = 'featured-collection-test-1'
  const testTextFile1Name = 'test-file-1.txt'

  let testDatasetIds: CreatedDatasetIdentifiers
  let featuredFileId: number

  beforeEach(async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      process.env.TEST_API_KEY
    )
  })

  beforeAll(async () => {
    ApiConfig.init(
      TestConstants.TEST_API_URL,
      DataverseApiAuthMechanism.API_KEY,
      process.env.TEST_API_KEY
    )

    try {
      await createCollectionViaApi(testCollectionAlias)
      await createCollectionViaApi(featuredCollectionAlias, testCollectionAlias)

      // Publish the collection to be featured otherwise it cannot be featured
      await publishCollectionViaApi(testCollectionAlias)
      await publishCollectionViaApi(featuredCollectionAlias)

      // Create a dataset to be featured
      try {
        testDatasetIds = await createDataset.execute(
          TestConstants.TEST_NEW_DATASET_DTO,
          testCollectionAlias
        )
      } catch (error) {
        throw new Error('Tests beforeAll(): Error while creating test dataset')
      }
      // Create a file to be featured
      await uploadFileViaApi(testDatasetIds.numericId, testTextFile1Name)

      // Get the file id
      try {
        const datasetFiles = await getDatasetFiles.execute(testDatasetIds.numericId)
        featuredFileId = datasetFiles.files[0].id
      } catch (error) {
        throw new Error('Tests beforeAll(): Error while getting dataset files')
      }

      await publishDatasetViaApi(testDatasetIds.numericId)
      await waitForNoLocks(testDatasetIds.numericId, 10)
    } catch (error) {
      throw new Error('Tests beforeAll(): Error while creating test data')
    }
  })

  afterAll(async () => {
    try {
      await deletePublishedDatasetViaApi(testDatasetIds.persistentId)
      await deleteCollectionViaApi(featuredCollectionAlias)
      await deleteCollectionViaApi(testCollectionAlias)
    } catch (error) {
      throw new Error('Tests afterAll(): Error while deleting test data')
    }
  })

  it('should successfully update the featured items of a collection', async () => {
    const newFeaturedItems: FeaturedItemsDTO = [
      {
        type: FeaturedItemType.CUSTOM,
        content: '<p class="rte-paragraph">Test content 1</p>',
        displayOrder: 0,
        file: undefined,
        keepFile: false
      },
      {
        type: FeaturedItemType.CUSTOM,
        content: '<p class="rte-paragraph">Test content 2</p>',
        displayOrder: 1,
        file: undefined,
        keepFile: false
      },
      {
        type: FeaturedItemType.CUSTOM,
        content: CONTENT_FIELD_WITH_ALL_TAGS,
        displayOrder: 2,
        file: createImageFile('featured-item-test-image-3.png'),
        keepFile: false
      },
      {
        type: FeaturedItemType.COLLECTION,
        dvObjectIdentifier: featuredCollectionAlias,
        displayOrder: 3
      },
      {
        type: FeaturedItemType.DATASET,
        dvObjectIdentifier: testDatasetIds.persistentId,
        displayOrder: 4
      },
      {
        type: FeaturedItemType.FILE,
        dvObjectIdentifier: featuredFileId.toString(),
        displayOrder: 5
      }
    ]

    const updatedFeaturedItemsResponse = await updateCollectionFeaturedItems.execute(
      testCollectionAlias,
      newFeaturedItems
    )

    const firstItemResponse = updatedFeaturedItemsResponse[0] as CustomFeaturedItem
    const secondItemResponse = updatedFeaturedItemsResponse[1] as CustomFeaturedItem
    const thirdItemResponse = updatedFeaturedItemsResponse[2] as CustomFeaturedItem
    const fourthItemResponse = updatedFeaturedItemsResponse[3] as DvObjectFeaturedItem
    const fifthItemResponse = updatedFeaturedItemsResponse[4] as DvObjectFeaturedItem
    const sixthItemResponse = updatedFeaturedItemsResponse[5] as DvObjectFeaturedItem

    expect(updatedFeaturedItemsResponse.length).toBe(6)

    expect(firstItemResponse.content).toBe((newFeaturedItems[0] as CustomFeaturedItem).content)
    expect(firstItemResponse.displayOrder).toBe(newFeaturedItems[0].displayOrder)
    expect(firstItemResponse.imageFileUrl).toBeUndefined()
    expect(firstItemResponse.imageFileName).toBeUndefined()

    expect(secondItemResponse.content).toBe((newFeaturedItems[1] as CustomFeaturedItem).content)
    expect(secondItemResponse.displayOrder).toBe(newFeaturedItems[1].displayOrder)
    expect(secondItemResponse.imageFileUrl).toBeUndefined()
    expect(secondItemResponse.imageFileName).toBeUndefined()

    expect(normalizeHtml(thirdItemResponse.content)).toEqual(
      normalizeHtml(CONTENT_FIELD_WITH_ALL_TAGS)
    )
    expect(thirdItemResponse.displayOrder).toBe(newFeaturedItems[2].displayOrder)
    expect(thirdItemResponse.imageFileName).toMatch(/^featured-item-\d+\.png$/)
    expect(thirdItemResponse.imageFileUrl).toContain(
      `/api/access/dataverseFeaturedItemImage/${updatedFeaturedItemsResponse[2].id}`
    )

    expect(fourthItemResponse.type).toBe(FeaturedItemType.COLLECTION)
    expect(fourthItemResponse.dvObjectIdentifier).toBe(featuredCollectionAlias)
    expect(fourthItemResponse.dvObjectDisplayName).toBe('Scientific Research')
    expect(fourthItemResponse.displayOrder).toBe(newFeaturedItems[3].displayOrder)
    expect(fourthItemResponse.id).toBeDefined()

    expect(fifthItemResponse.type).toBe(FeaturedItemType.DATASET)
    expect(fifthItemResponse.dvObjectIdentifier).toBe(testDatasetIds.persistentId)
    expect(fifthItemResponse.dvObjectDisplayName).toBe(
      'Dataset created using the createDataset use case'
    )
    expect(fifthItemResponse.displayOrder).toBe(newFeaturedItems[4].displayOrder)
    expect(fifthItemResponse.id).toBeDefined()

    expect(sixthItemResponse.type).toBe(FeaturedItemType.FILE)
    expect(sixthItemResponse.dvObjectIdentifier).toBe(featuredFileId.toString())
    expect(sixthItemResponse.dvObjectDisplayName).toBe(testTextFile1Name)
    expect(sixthItemResponse.displayOrder).toBe(newFeaturedItems[5].displayOrder)
    expect(sixthItemResponse.id).toBeDefined()
  })

  test('should throw an error when collection does not exist', async () => {
    const newFeaturedItems: FeaturedItemsDTO = [
      {
        type: FeaturedItemType.CUSTOM,
        content: '<p class="rte-paragraph">Test content 1</p>',
        displayOrder: 0,
        file: undefined,
        keepFile: false
      },
      {
        type: FeaturedItemType.CUSTOM,
        content: '<p class="rte-paragraph">Test content 2</p>',
        displayOrder: 1,
        file: undefined,
        keepFile: false
      },
      {
        type: FeaturedItemType.CUSTOM,
        content: '<p class="rte-paragraph">Test content 3</p>',
        displayOrder: 2,
        file: createImageFile('featured-item-test-image-3.png'),
        keepFile: false
      }
    ]
    const invalidCollectionAlias = 'invalid-collection-alias'
    let writeError: WriteError | undefined

    try {
      await updateCollectionFeaturedItems.execute(invalidCollectionAlias, newFeaturedItems)
    } catch (error) {
      writeError = error as WriteError
    } finally {
      expect(writeError).toBeInstanceOf(WriteError)
      expect((writeError as WriteError).message).toEqual(
        `There was an error when writing the resource. Reason was: [404] Can't find dataverse with identifier='${invalidCollectionAlias}'`
      )
    }
  })

  test('should throw an error when featured item content is empty', async () => {
    const newFeaturedItems: FeaturedItemsDTO = [
      {
        type: FeaturedItemType.CUSTOM,
        content: '',
        displayOrder: 0,
        file: undefined,
        keepFile: false
      }
    ]
    let writeError: WriteError | undefined

    try {
      await updateCollectionFeaturedItems.execute(testCollectionAlias, newFeaturedItems)
    } catch (error) {
      writeError = error as WriteError
    } finally {
      expect(writeError).toBeInstanceOf(WriteError)
      expect((writeError as WriteError).message).toEqual(
        "There was an error when writing the resource. Reason was: [400] Featured item 'content' property should be provided and not empty."
      )
    }
  })

  describe('keepFile behaviour', () => {
    let testFeaturedItemId: number
    let originalImage: Buffer

    async function fetchFeaturedItemImage(itemId: number): Promise<Buffer> {
      const { data, status } = await axios.get<Buffer>(
        `${TestConstants.TEST_API_URL}/access/dataverseFeaturedItemImage/${itemId}`,
        {
          headers: { 'X-Dataverse-Key': process.env.TEST_API_KEY },
          responseType: 'arraybuffer'
        }
      )
      expect(status).toBe(200)
      return data
    }

    const testFeaturedItemContent = '<p class="rte-paragraph">Test content</p>'
    const testFeaturedItemFilename = 'featured-item-test-image.png'

    beforeEach(async () => {
      try {
        const featuredItemCreated = await createCollectionCustomFeaturedItemViaApi(
          testCollectionAlias,
          {
            content: testFeaturedItemContent,
            displayOrder: 1,
            withFile: true,
            fileName: testFeaturedItemFilename
          }
        )

        testFeaturedItemId = featuredItemCreated.id
        originalImage = await fetchFeaturedItemImage(testFeaturedItemId)
      } catch (error) {
        throw new Error(`Error while creating collection featured item in ${testCollectionAlias}`)
      }
    })

    afterEach(async () => {
      try {
        await deleteCollectionFeaturedItemViaApi(testFeaturedItemId)
      } catch (error) {
        throw new Error(
          `Tests afterAll(): Error while deleting featured item with id ${testFeaturedItemId}`
        )
      }
    })

    it('should keep existing file for a featured item if file is undefined and keepFile is true', async () => {
      const newFeaturedItems: FeaturedItemsDTO = [
        {
          id: testFeaturedItemId,
          type: FeaturedItemType.CUSTOM,
          content: '<p class="rte-paragraph">Test content Updated</p>',
          displayOrder: 0,
          file: undefined,
          keepFile: true
        }
      ]

      const updatedFeaturedItemsResponse = await updateCollectionFeaturedItems.execute(
        testCollectionAlias,
        newFeaturedItems
      )

      expect(updatedFeaturedItemsResponse.length).toBe(1)

      const updatedFeaturedItem = updatedFeaturedItemsResponse[0] as CustomFeaturedItem

      expect(updatedFeaturedItem.content).toBe((newFeaturedItems[0] as CustomFeaturedItem).content)
      expect(updatedFeaturedItem.displayOrder).toBe(newFeaturedItems[0].displayOrder)
      // Should keep the existing file even if a file was not provided because keepFile is true
      expect(updatedFeaturedItem.imageFileName).toMatch(/^featured-item-\d+\.png$/)
      expect(await fetchFeaturedItemImage(testFeaturedItemId)).toEqual(originalImage)
      expect(updatedFeaturedItem.imageFileUrl).toContain(
        `/api/access/dataverseFeaturedItemImage/${updatedFeaturedItem.id}`
      )
    })

    it('should remove existing file for a featured item if file is undefined and keepFile is false', async () => {
      const newFeaturedItems: FeaturedItemsDTO = [
        {
          id: testFeaturedItemId,
          type: FeaturedItemType.CUSTOM,
          content: '<p class="rte-paragraph">Test content Updated</p>',
          displayOrder: 0,
          file: undefined,
          keepFile: false
        }
      ]

      const updatedFeaturedItemsResponse = await updateCollectionFeaturedItems.execute(
        testCollectionAlias,
        newFeaturedItems
      )

      expect(updatedFeaturedItemsResponse.length).toBe(1)

      const updatedFeaturedItem = updatedFeaturedItemsResponse[0] as CustomFeaturedItem

      expect(updatedFeaturedItem.content).toBe((newFeaturedItems[0] as CustomFeaturedItem).content)
      expect(updatedFeaturedItem.displayOrder).toBe(newFeaturedItems[0].displayOrder)
      expect(updatedFeaturedItem.imageFileUrl).toBeUndefined()
      expect(updatedFeaturedItem.imageFileName).toBeUndefined()
    })

    it('should replace existing file for a featured item if a new file is provided and keepFile is false', async () => {
      const newFeaturedItems: FeaturedItemsDTO = [
        {
          id: testFeaturedItemId,
          type: FeaturedItemType.CUSTOM,
          content: '<p class="rte-paragraph">Test content Updated</p>',
          displayOrder: 0,
          file: createImageFile('featured-item-test-image-updated.png', 'white'),
          keepFile: false
        }
      ]

      const updatedFeaturedItemsResponse = await updateCollectionFeaturedItems.execute(
        testCollectionAlias,
        newFeaturedItems
      )

      expect(updatedFeaturedItemsResponse.length).toBe(1)

      const updatedFeaturedItem = updatedFeaturedItemsResponse[0] as CustomFeaturedItem

      expect(updatedFeaturedItem.content).toBe((newFeaturedItems[0] as CustomFeaturedItem).content)
      expect(updatedFeaturedItem.displayOrder).toBe(newFeaturedItems[0].displayOrder)
      expect(updatedFeaturedItem.imageFileName).toMatch(/^featured-item-\d+\.png$/)
      expect(await fetchFeaturedItemImage(testFeaturedItemId)).not.toEqual(originalImage)
      expect(updatedFeaturedItem.imageFileUrl).toContain(
        `/api/access/dataverseFeaturedItemImage/${updatedFeaturedItem.id}`
      )
    })

    it('should not replace existing file for a featured item if a new file is provided but keepFile is true', async () => {
      const newFeaturedItems: FeaturedItemsDTO = [
        {
          id: testFeaturedItemId,
          type: FeaturedItemType.CUSTOM,
          content: '<p class="rte-paragraph">Test content Updated</p>',
          displayOrder: 0,
          file: createImageFile('featured-item-test-image-updated.png', 'white'),
          keepFile: true
        }
      ]

      const updatedFeaturedItemsResponse = await updateCollectionFeaturedItems.execute(
        testCollectionAlias,
        newFeaturedItems
      )

      const testFeaturedItem = updatedFeaturedItemsResponse[0] as CustomFeaturedItem

      expect(updatedFeaturedItemsResponse.length).toBe(1)

      expect(testFeaturedItem.content).toBe((newFeaturedItems[0] as CustomFeaturedItem).content)
      expect(testFeaturedItem.displayOrder).toBe(newFeaturedItems[0].displayOrder)
      // Should keep the existing file even if a file was provided because keepFile is true
      expect(testFeaturedItem.imageFileName).toMatch(/^featured-item-\d+\.png$/)
      expect(await fetchFeaturedItemImage(testFeaturedItemId)).toEqual(originalImage)
      expect(testFeaturedItem.imageFileUrl).toContain(
        `/api/access/dataverseFeaturedItemImage/${updatedFeaturedItemsResponse[0].id}`
      )
    })
  })
})
