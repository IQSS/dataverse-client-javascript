export interface DatasetThumbnailCandidate {
  /** Missing when the server cannot generate an image preview. */
  base64Image?: string
  dataFileId?: number
}
