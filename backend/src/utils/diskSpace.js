const fs = require('fs');
const { UPLOAD_BASE, DATA_DIR } = require('../config/paths');

// 返回指定路径所在文件系统对非特权用户可用的剩余字节数（bavail × bsize）。
// 用于上传前检查磁盘空间，避免 SD 卡写满导致写入静默失败。
function getAvailableBytes(targetPath) {
  const stats = fs.statfsSync(targetPath);
  return stats.bavail * stats.bsize;
}

// 上传所在文件系统的剩余字节数（前端预检用）。
// 上传目录可能尚未创建（首个上传前），此时逐级回退到上级目录——
// statfs 只关心路径所在的文件系统，同一 DATA_DIR 下结果一致。
function getUploadAvailableBytes() {
  for (const dir of [UPLOAD_BASE, DATA_DIR, process.cwd()]) {
    try {
      return getAvailableBytes(dir);
    } catch {
      // 目录不存在等，尝试更上一级
    }
  }
  return null;
}

// 字节数转人类可读文本（提示「当前剩余空间」时用）
function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '未知';
  const GB = 1024 ** 3;
  const MB = 1024 ** 2;
  const KB = 1024;
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`;
  if (bytes >= MB) return `${Math.floor(bytes / MB)} MB`;
  if (bytes >= KB) return `${Math.floor(bytes / KB)} KB`;
  return `${bytes} B`;
}

module.exports = { getAvailableBytes, getUploadAvailableBytes, formatBytes };
