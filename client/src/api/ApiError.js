// Every failed API call becomes an ApiError (SDS 7.5), so pages handle
// failures one way: show fieldErrors under fields, message in a banner.
export class ApiError extends Error {
  constructor({ status, code, message, details = null, requestId = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  // { fieldName: message } for showing errors next to form fields.
  get fieldErrors() {
    if (this.details?.fields) return this.details.fields;
    if (this.details?.field) return { [this.details.field]: this.message };
    return {};
  }

  get isNetworkError() {
    return this.status === 0;
  }
}
