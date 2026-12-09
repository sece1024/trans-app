const logger = require('./logger');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const decodeFilename = require('../utils/decodeFilename');
const { UPLOAD_BASE } = require('./paths');
const { getAvailableBytes } = require('../utils/diskSpace');

// 上传前要求的最低剩余空间余量：低于它直接 507 拒绝，
// 避免把磁盘写到最后一字节导致 SQLite / 日志无处可写。
const MIN_UPLOAD_FREE_BYTES = 1024 * 1024; // 1MB

// 确保上传目录存在
function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    logger.info('[multer] create: ' + dir);
    fs.mkdirSync(dir, { recursive: true });
  }
}

// 若目标文件已存在（同毫秒同名），在扩展名前追加递增后缀避免覆盖
function uniqueName(dir, filename) {
  if (!fs.existsSync(path.join(dir, filename))) return filename;
  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length);
  let i = 1;
  while (fs.existsSync(path.join(dir, `${stem}-${i}${ext}`))) i += 1;
  return `${stem}-${i}${ext}`;
}

// 创建存储配置
function createStorage(subDir, nameGenerator) {
  const uploadDir = path.join(UPLOAD_BASE, subDir);

  return {
    uploadDir,
    storage: multer.diskStorage({
      destination: function (req, file, cb) {
        ensureDir(uploadDir);
        cb(null, uploadDir);
      },
      filename: function (req, file, cb) {
        // 控制字符（NUL/换行等）入口即被 sanitizeFilename 拒绝，这里先清洗保证写出的文件都可读回
        const originalName = decodeFilename(file.originalname).replace(/[\x00-\x1f\x7f]/g, '_');
        cb(null, uniqueName(uploadDir, nameGenerator(originalName)));
      },
    }),
  };
}

// 文件上传配置（保留原始文件名 + 时间戳前缀）
const fileStorage = createStorage('files', (originalName) => {
  return `${Date.now()}-${originalName}`;
});

// 图片上传配置（保留原始文件名 + 时间戳前缀，与文件一致）
const imageStorage = createStorage('images', (originalName) => {
  return `${Date.now()}-${originalName}`;
});

// 图片只接受 image/* MIME（与大小无关，仍然生效）
const imageFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(Object.assign(new Error('Only image files are allowed'), { code: 'INVALID_IMAGE_TYPE' }));
  }
};

// 上传中间件工厂：不设固定大小上限，每个请求按「当前磁盘剩余空间」动态设置
// multer 的 fileSize —— 空间足够即可上传，写满前由 busboy 截断并以
// LIMIT_FILE_SIZE 上抛（errorHandler 转 507 并提示剩余空间）。
// statfs 失败时不设上限，由 ENOSPC 兜底（errorHandler 同样返回 507）。
function createUpload(uploadDir, storage, fileFilter) {
  return {
    single(fieldName) {
      return (req, res, next) => {
        let availableBytes = null;
        try {
          availableBytes = getAvailableBytes(uploadDir);
        } catch (error) {
          logger.warn('[multer] statfs failed, upload without size limit:', error);
        }
        const options = { storage };
        if (fileFilter) options.fileFilter = fileFilter;
        if (availableBytes !== null) options.limits = { fileSize: availableBytes };
        multer(options).single(fieldName)(req, res, (error) => {
          if (error && error.code === 'LIMIT_FILE_SIZE') {
            // 附上探测时的剩余空间，供 errorHandler 生成提示
            error.availableBytes = availableBytes;
          }
          next(error);
        });
      };
    },
  };
}

const fileUpload = createUpload(fileStorage.uploadDir, fileStorage.storage);
const imageUpload = createUpload(imageStorage.uploadDir, imageStorage.storage, imageFileFilter);

module.exports = {
  fileUpload,
  imageUpload,
  fileDir: fileStorage.uploadDir,
  imageDir: imageStorage.uploadDir,
  MIN_UPLOAD_FREE_BYTES,
};
