const multer = require('multer');

function normalizeSet(values = []) {
  return new Set(values.map((value) => String(value).trim().toLowerCase()).filter(Boolean));
}

function createMediaUploadMiddleware({
  maxFileBytes,
  allowedExtensions,
  allowedMimeTypes,
  fieldName = 'multipartFile',
  sizeErrorCode = 'MEDIA_FILE_TOO_LARGE',
  typeErrorCode = 'MEDIA_FILE_TYPE_NOT_ALLOWED'
}) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileBytes, files: 1, fields: 12 },
    fileFilter(req, file, callback) {
      const name = String(file.originalname || '').toLowerCase();
      const extensionIndex = name.lastIndexOf('.');
      const extension = extensionIndex >= 0 ? name.slice(extensionIndex) : '';
      const mimeType = String(file.mimetype || '').toLowerCase();

      const extensionAllowed = allowedExtensions.size === 0 || allowedExtensions.has(extension);
      const mimeAllowed = allowedMimeTypes.size === 0 || allowedMimeTypes.has(mimeType);

      if (!extensionAllowed || !mimeAllowed) {
        const error = new Error('The uploaded file type is not allowed.');
        error.code = typeErrorCode;
        return callback(error);
      }

      return callback(null, true);
    }
  }).single(fieldName);

  return function receiveMediaUpload(req, res, next) {
    upload(req, res, (error) => {
      if (!error) {
        return next();
      }

      const isTooLarge = error.code === 'LIMIT_FILE_SIZE';

      return res.status(isTooLarge ? 413 : 400).json({
        success: false,
        error: {
          code: isTooLarge ? sizeErrorCode : (error.code || 'MEDIA_FILE_INVALID'),
          message: isTooLarge
            ? `The file exceeds the maximum size of ${Math.round(maxFileBytes / 1024)} KB.`
            : (error.message || 'Unable to read the uploaded media file.')
        },
        requestId: req.requestId
      });
    });
  };
}

const receiveZkongProductImageFile = createMediaUploadMiddleware({
  maxFileBytes: Number(process.env.ZKONG_MEDIA_PRODUCT_IMAGE_MAX_BYTES || 600 * 1024),
  allowedExtensions: normalizeSet(['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp']),
  allowedMimeTypes: normalizeSet(['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/webp'])
});

const receiveZkongPictureProductFile = receiveZkongProductImageFile;

const receiveZkongMerchantAssetFile = createMediaUploadMiddleware({
  maxFileBytes: Number(process.env.ZKONG_MEDIA_MERCHANT_ASSET_MAX_BYTES || 10 * 1024 * 1024),
  allowedExtensions: normalizeSet(['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.mp3', '.wav', '.wma']),
  allowedMimeTypes: normalizeSet([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/bmp',
    'image/webp',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'audio/x-ms-wma',
    'audio/mp3',
    'audio/x-mp3'
  ])
});

const receiveZkongMerchantVideoFile = createMediaUploadMiddleware({
  maxFileBytes: Number(process.env.ZKONG_MEDIA_VIDEO_MAX_BYTES || 100 * 1024 * 1024),
  allowedExtensions: normalizeSet(['.mp4', '.avi', '.rmvb', '.flv', '.3gp']),
  allowedMimeTypes: normalizeSet(['video/mp4', 'video/x-msvideo', 'video/x-flv', 'video/3gpp', 'video/3gpp2', 'video/rmvb'])
});

module.exports = {
  createMediaUploadMiddleware,
  receiveZkongProductImageFile,
  receiveZkongPictureProductFile,
  receiveZkongMerchantAssetFile,
  receiveZkongMerchantVideoFile
};