// Upload keys are made by /api/upload-url, so submit only accepts keys shaped exactly like that.
export const SUBMISSION_KEY = /^submissions\/[0-9a-f-]{36}\.(jpe?g|png|tiff?)$/;
export const FEATURED_KEY =
  /^(submissions|featured)\/[0-9a-f-]{36}\.(jpe?g|png|tiff?|webp)$/;
export const EXT_FOR_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/tiff": "tif",
  "image/webp": "webp",
};
// Keep temporary objects isolated from originals. Accept previously issued
// grants only while a matching owner row is live in photographer_uploads.
export const INCOMING_KEY = /^incoming\/[0-9a-f-]{36}\.(jpe?g|png|tiff?)$/;
