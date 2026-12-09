const logger = require('../config/logger');
const { formatBytes } = require('../utils/diskSpace');

// 全局错误处理中间件
function errorHandler(err, req, res, next) {
  logger.error(`[Error] ${req.method} ${req.path}: ${err.message}`);

  // express.json() 解析失败（请求体非法 JSON）——属客户端错误，返回 400
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON body' });
  }

  // Multer 文件大小超限——上传不再有固定上限，触发即意味着写到磁盘剩余空间耗尽，
  // multer.js 会把探测时的剩余空间挂在 error.availableBytes 上
  if (err.code === 'LIMIT_FILE_SIZE') {
    const free =
      typeof err.availableBytes === 'number'
        ? `（当前剩余约 ${formatBytes(err.availableBytes)}）`
        : '';
    return res.status(507).json({
      message: `存储空间不足${free}，请清理后重试`,
    });
  }

  // Multer 文件类型错误
  if (err.code === 'INVALID_IMAGE_TYPE') {
    return res.status(400).json({
      message: err.message,
    });
  }

  // 磁盘空间不足（SD 卡写满等）
  if (err.code === 'ENOSPC') {
    return res.status(507).json({
      message: '存储空间不足',
    });
  }

  // 默认 500 错误
  res.status(err.status || 500).json({
    message: err.status && err.status < 500 ? err.message : 'Internal server error',
  });
}

module.exports = errorHandler;
