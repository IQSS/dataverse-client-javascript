import axios from 'axios'
import { randomUUID } from 'node:crypto'
import { readFile } from 'fs/promises'
import { DatasetThumbnailCandidate } from '../../../src/datasets/domain/models/DatasetThumbnailCandidate'
import { createApiTokenViaApi } from '../users/apiTokenHelper'
import { TestConstants } from '../TestConstants'

export const datasetThumbnailFileName = 'dataset-thumbnail.png'
export const datasetThumbnailJpegFileName = 'dataset-thumbnail.jpg'

export async function readDatasetThumbnailFile(
  fileName = datasetThumbnailFileName,
  contentType = 'image/png'
): Promise<Blob> {
  return new Blob([await readFile(`${__dirname}/../files/${fileName}`)], {
    type: contentType
  })
}

export function decodeThumbnailCandidate(candidate: DatasetThumbnailCandidate): Buffer {
  if (candidate.base64Image === undefined) {
    throw new Error('Expected a thumbnail candidate with an image preview')
  }
  expect(candidate.base64Image).toMatch(/^data:image\/png;base64,/)
  return Buffer.from(candidate.base64Image.replace(/^data:image\/png;base64,/, ''), 'base64')
}

export async function expectPngThumbnail(
  thumbnail: Blob | undefined,
  candidate: DatasetThumbnailCandidate
): Promise<Buffer> {
  expect(thumbnail).toBeDefined()
  expect(thumbnail?.type).toBe('image/png')
  const bytes = Buffer.from(await (thumbnail as Blob).arrayBuffer())
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  expect(bytes.subarray(12, 16).toString()).toBe('IHDR')
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(0)
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(0)
  expect(bytes).toEqual(decodeThumbnailCandidate(candidate))
  return bytes
}

export async function createDatasetThumbnailViewer(
  datasetId: number
): Promise<{ apiKey: string; cleanup: () => Promise<void> }> {
  const username = `thumbnail${randomUUID().replace(/-/g, '')}`
  const headers = { 'X-Dataverse-Key': process.env.TEST_API_KEY }
  let userCreated = false
  let assignmentId: number | undefined
  const cleanup = async (): Promise<void> => {
    try {
      if (assignmentId !== undefined) {
        await axios.delete(
          `${TestConstants.TEST_API_URL}/datasets/${datasetId}/assignments/${assignmentId}`,
          { headers }
        )
      }
    } finally {
      if (userCreated) {
        await axios.delete(`${TestConstants.TEST_API_URL}/admin/authenticatedUsers/${username}`, {
          headers
        })
      }
    }
  }
  try {
    const apiKey = await createApiTokenViaApi(username)
    userCreated = true
    // The built-in Member role can view drafts but cannot edit dataset thumbnails.
    const assignment = await axios.post(
      `${TestConstants.TEST_API_URL}/datasets/${datasetId}/assignments`,
      { assignee: `@${username}`, role: 'member' },
      { headers }
    )
    assignmentId = assignment.data.data.id
    return { apiKey, cleanup }
  } catch (error) {
    await cleanup()
    throw error
  }
}
