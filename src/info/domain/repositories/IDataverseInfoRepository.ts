import { DatasetMetadataExportFormats } from '../models/DatasetMetadataExportFormats'
import { DataverseVersion } from '../models/DataverseVersion'

export interface IDataverseInfoRepository {
  getDataverseVersion(): Promise<DataverseVersion>
  getTotalDownloadCount(collectionAlias?: string): Promise<number>
  getZipDownloadLimit(): Promise<number>
  getMaxEmbargoDurationInMonths(): Promise<number>
  getApplicationTermsOfUse(lang?: string): Promise<string>
  getAvailableDatasetMetadataExportFormats(): Promise<DatasetMetadataExportFormats>
  getDatasetPublishPopupCustomText(): Promise<string>
  getPublishDatasetDisclaimerText(): Promise<string>
}
