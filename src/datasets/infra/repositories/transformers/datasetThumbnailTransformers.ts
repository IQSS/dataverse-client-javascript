import { DatasetThumbnailCandidate } from '../../../domain/models/DatasetThumbnailCandidate'
import { DatasetThumbnailCandidatesPayload } from './DatasetThumbnailCandidatesPayload'

export const transformDatasetThumbnailCandidatesResponseToDatasetThumbnailCandidates = (
  payload: DatasetThumbnailCandidatesPayload
): DatasetThumbnailCandidate[] => {
  return payload.map((item) => {
    const candidate: DatasetThumbnailCandidate = {}
    if (item.base64image !== undefined) {
      candidate.base64Image = item.base64image
    }
    if (item.dataFileId !== undefined) {
      candidate.dataFileId = item.dataFileId
    }
    return candidate
  })
}
