import { copyToClipboard } from './copyToClipboard';

export async function downloadFile(url, filename) {
  // 先 HEAD 探测状态：anchor 点击不会暴露 404 等错误，
  // 不探测时调用方的 catch 分支永远不会触发
  const res = await fetch(url, { method: 'HEAD' });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);

  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function copyLink(path, toast) {
  const url = `${window.location.origin}${path}`;
  try {
    await copyToClipboard(url);
    toast('链接已复制', 'success');
  } catch {
    toast('复制失败', 'error');
  }
}

export function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const size = (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1);
  return `${size} ${units[i]}`;
}

// 上传没有固定大小上限，只受磁盘剩余空间约束：
// availableBytes 来自 GET /api/disk-space，文件放不下时返回提示（否则 null）。
// 查不到剩余空间（接口失败）时不拦截，交由后端把关。
export function checkDiskSpace(file, availableBytes) {
  if (typeof availableBytes !== 'number') return null;
  if (file.size > availableBytes) {
    return `文件 ${formatFileSize(file.size)} 超过当前剩余空间 ${formatFileSize(availableBytes)}，请清理后重试`;
  }
  return null;
}

export async function pulseSuccess(controlsRef) {
  if (controlsRef.current) {
    await controlsRef.current.start({
      scale: [1, 1.018, 1],
      transition: { duration: 0.45, ease: 'easeOut' },
    });
  }
}
