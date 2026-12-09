const { imageUpload, imageDir: uploadDir, MIN_UPLOAD_FREE_BYTES } = require('../config/multer');
const FileService = require('../services/fileService');
const { buildCrudRouter } = require('./crudRouter');

const imageService = new FileService(uploadDir);

// 图片 CRUD 路由
module.exports = buildCrudRouter({
  basePath: '/images',
  upload: imageUpload,
  uploadField: 'image',
  uploadDir,
  minFreeBytes: MIN_UPLOAD_FREE_BYTES,
  service: imageService,
  resourceName: 'image',
});
