import axios, { AxiosResponse } from 'axios'
import { ReadError } from '../../domain/repositories/ReadError'
import { WriteError } from '../../domain/repositories/WriteError'
import { buildRequestConfig, buildRequestUrl } from './apiConfigBuilders'
import { ApiConstants } from './ApiConstants'

export abstract class ApiRepository {
  public async doGet(
    apiEndpoint: string,
    authRequired = false,
    queryParams: object | URLSearchParams = {}
  ): Promise<AxiosResponse> {
    return await axios
      .get(buildRequestUrl(apiEndpoint), buildRequestConfig(authRequired, queryParams))
      .then((response) => response)
      .catch((error) => {
        throw new ReadError(this.buildErrorMessage(error), this.getErrorStatusCode(error))
      })
  }

  protected async doGetOptionalBinary(
    apiEndpoint: string
  ): Promise<AxiosResponse<ArrayBuffer> | undefined> {
    const requestConfig = buildRequestConfig(true, {})
    // Axios' Node adapter needs arraybuffer to preserve bytes before Blob conversion.
    requestConfig.responseType = 'arraybuffer'

    try {
      return await axios.get<ArrayBuffer>(buildRequestUrl(apiEndpoint), requestConfig)
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return undefined
      }
      throw new ReadError(this.buildErrorMessage(error), this.getErrorStatusCode(error))
    }
  }

  public async doPost(
    apiEndpoint: string,
    data: string | object | boolean,
    queryParams: object = {},
    contentType: string = ApiConstants.CONTENT_TYPE_APPLICATION_JSON
  ): Promise<AxiosResponse> {
    return await this.doRequest('post', apiEndpoint, data, queryParams, contentType)
  }

  public async doPut(
    apiEndpoint: string,
    data: string | object | boolean,
    queryParams: object = {},
    contentType: string = ApiConstants.CONTENT_TYPE_APPLICATION_JSON
  ): Promise<AxiosResponse> {
    return await this.doRequest('put', apiEndpoint, data, queryParams, contentType)
  }

  public async doDelete(apiEndpoint: string, queryParams: object = {}): Promise<AxiosResponse> {
    return await axios
      .delete(buildRequestUrl(apiEndpoint), buildRequestConfig(true, queryParams))
      .then((response) => response)
      .catch((error) => {
        throw new WriteError(this.buildErrorMessage(error), this.getErrorStatusCode(error))
      })
  }

  protected buildApiEndpoint(
    resourceName: string,
    operation?: string,
    resourceId?: number | string
  ) {
    const operationSegment = operation ? `/${operation}` : ''

    return typeof resourceId === 'number'
      ? `/${resourceName}/${resourceId}${operationSegment}`
      : typeof resourceId === 'string'
      ? `/${resourceName}/:persistentId${operationSegment}?persistentId=${resourceId}`
      : `/${resourceName}${operationSegment}`
  }

  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  private getErrorStatusCode(error: any): number | undefined {
    const status = error?.response?.status
    return typeof status === 'number' ? status : undefined
  }

  // eslint-disable-next-line  @typescript-eslint/no-explicit-any
  private buildErrorMessage(error: any): string {
    const status =
      error.response && error.response.status ? error.response.status : 'unknown error status'
    let data = error.response?.data
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      const text = new TextDecoder().decode(data)
      try {
        data = JSON.parse(text)
      } catch {
        data = { message: text }
      }
    }
    const message = data ? ` ${data.message}` : ''
    return `[${status}]${message}`
  }

  private async doRequest(
    method: 'post' | 'put',
    apiEndpoint: string,
    data: string | object | boolean,
    queryParams: object = {},
    contentType: string = ApiConstants.CONTENT_TYPE_APPLICATION_JSON
  ): Promise<AxiosResponse> {
    let requestData = data

    if (contentType === ApiConstants.CONTENT_TYPE_APPLICATION_JSON) {
      if (typeof data === 'object' || typeof data === 'boolean') {
        requestData = JSON.stringify(data)
      }
    }

    const requestUrl = buildRequestUrl(apiEndpoint)
    const requestConfig = buildRequestConfig(true, queryParams, contentType)

    try {
      const response = await axios[method](requestUrl, requestData, requestConfig)
      return response
    } catch (error) {
      throw new WriteError(this.buildErrorMessage(error), this.getErrorStatusCode(error))
    }
  }
}
