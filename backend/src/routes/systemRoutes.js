const express = require('express');
const router = express.Router();
const internet = require('../utils/internet');
const logger = require('../config/logger');
const { getUploadAvailableBytes } = require('../utils/diskSpace');
const { MAX_CLIPBOARD_HISTORY } = require('../config/limits');

// 获取服务器IP地址
router.get('/server-info', (req, res, next) => {
  try {
    const ips = internet.getInternetInfos();

    res.json({
      ips: ips,
      port: process.env.PORT || 5001,
      // 剪贴板历史上限可由环境变量配置，前端不能再用编译期常量判断「已满」
      maxClipboardHistory: MAX_CLIPBOARD_HISTORY,
    });
  } catch (error) {
    logger.error('get server-info failed:', error);
    next(error);
  }
});

// 上传目录所在文件系统的实时剩余空间：上传没有固定大小上限，
// 前端在上传前查询它做预检（不能缓存到 server-info，空间随时在变）
router.get('/disk-space', (req, res) => {
  const availableBytes = getUploadAvailableBytes();
  if (availableBytes === null) {
    return res.status(500).json({ message: 'failed to read disk space' });
  }
  res.json({ availableBytes });
});

module.exports = router;
