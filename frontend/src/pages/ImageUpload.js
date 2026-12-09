import { useState, useCallback, useRef } from 'react';
import { useToast } from '../context/ToastContext';
import { api } from '../api/client';
import { downloadFile, copyLink, pulseSuccess, checkDiskSpace } from '../utils/uploadHelpers';
import { isSelfKeyboardEvent } from '../utils/keyboard';
import useResourceList from '../hooks/useResourceList';
import ResourceGrid from '../components/ResourceGrid';
import UploadZone from '../components/UploadZone';
import ImagePreview from '../components/ImagePreview';

function ImageUpload() {
  const [selectedImage, setSelectedImage] = useState(null);
  const [isLoading, setIsLoading]         = useState(false);
  const [previewIndex, setPreviewIndex]   = useState(null);
  const uploadControlsRef = useRef(null);
  const toast = useToast();

  const getImagesPage = useCallback(
    (limit, cursor) => api.getImages(limit, cursor),
    []
  );
  const removeImage = useCallback((item) => api.deleteImage(item.filename), []);

  const {
    items: imageList,
    total,
    isLoading: isLoadingList,
    hasMore,
    loadingMore,
    loadMore,
    reload: getImageList,
    deletingId,
    handleDelete,
  } = useResourceList({
    fetchPage: getImagesPage,
    remove: removeImage,
    messages: {
      loadFailed: '获取图片失败',
      removeFailed: '删除失败',
      removed: '已删除',
    },
  });

  const handleImageChange = (file) => {
    if (file?.type.startsWith('image/')) setSelectedImage(file);
    else toast('请选择有效的图片文件', 'error');
  };

  const handleUpload = async () => {
    if (!selectedImage) { toast('请先选择图片', 'error'); return; }
    setIsLoading(true);
    try {
      // 上传没有固定大小上限，只受磁盘剩余空间约束：先实时查询剩余空间做预检
      try {
        const { availableBytes } = await api.getDiskSpace();
        const spaceError = checkDiskSpace(selectedImage, availableBytes);
        if (spaceError) { toast(spaceError, 'error'); return; }
      } catch {
        // 查不到剩余空间不阻塞上传，由后端写盘时把关
      }
      const formData = new FormData();
      formData.append('image', selectedImage);
      await api.uploadImage(formData);
      setSelectedImage(null);
      await getImageList();
      await pulseSuccess(uploadControlsRef);
      toast('图片上传成功', 'success');
    } catch (error) {
      // 展示后端的具体原因（如「存储空间不足（当前剩余约 X）」）
      toast(error?.message || '上传失败', 'error');
    }
    finally   { setIsLoading(false); }
  };

  const handleDownload = async (filename, originalName) => {
    try {
      await downloadFile(`/api/images/download/${encodeURIComponent(filename)}`, originalName);
    } catch { toast('下载失败', 'error'); }
  };

  const handleCopyLink = async (filename) => {
    await copyLink(`/api/images/${encodeURIComponent(filename)}`, toast);
  };

  return (
    <div className="page">
      <header className="page-header">
        <h1 className="page-title">图片</h1>
        <p className="page-subtitle">上传图片后可直接预览、下载，或复制链接分享。</p>
      </header>

      <UploadZone
        icon="🖼️"
        label="选择图片"
        accept="image/*"
        hint={selectedImage ? `已选择：${selectedImage.name}` : ''}
        isLoading={isLoading}
        onFileChange={handleImageChange}
        onUpload={handleUpload}
        controlsRef={uploadControlsRef}
      />

      {imageList.length > 0 && (
        <p className="section-header">图片库 · {total || imageList.length} 张</p>
      )}

      <ResourceGrid
        items={imageList}
        isLoading={isLoadingList}
        getItemKey={(image) => image.filename}
        itemClassName="image-card"
        itemMotionProps={(image, index) => ({
          role: 'button',
          tabIndex: 0,
          'aria-label': `预览图片：${image.originalName}`,
          onClick: () => setPreviewIndex(index),
          onKeyDown: (e) => {
            if (!isSelfKeyboardEvent(e)) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setPreviewIndex(index);
            }
          },
        })}
        hasMore={hasMore}
        loadingMore={loadingMore}
        onLoadMore={loadMore}
        emptyIcon="🖼️"
        emptyTitle="暂无图片"
        emptyDescription="点击上方区域上传图片"
        renderItem={(image) => (
          <>
            <img
              src={`/api/images/${encodeURIComponent(image.filename)}`}
              alt={image.originalName}
              loading="lazy"
            />
            <div className="image-overlay">
              <p className="image-name-overlay">{image.originalName}</p>
              <div className="card-actions">
                <button className="btn--icon" onClick={(e) => { e.stopPropagation(); handleCopyLink(image.filename); }}>🔗 链接</button>
                <button className="btn--icon" onClick={(e) => { e.stopPropagation(); handleDownload(image.filename, image.originalName); }}>↓ 下载</button>
                <button className="btn--icon btn--danger" onClick={(e) => { e.stopPropagation(); handleDelete(image); }}>删除</button>
              </div>
            </div>
            {deletingId === image.filename && (
              <div className="card-loading"><span className="spinner" /></div>
            )}
          </>
        )}
      />

      {/* 保持挂载，AnimatePresence 才能播放关闭动画 */}
      <ImagePreview
        open={previewIndex !== null}
        images={imageList}
        currentIndex={previewIndex ?? 0}
        onClose={() => setPreviewIndex(null)}
        onNavigate={setPreviewIndex}
      />
    </div>
  );
}

export default ImageUpload;