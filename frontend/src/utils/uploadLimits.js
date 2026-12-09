// 上传/剪贴板上限统一在此定义，禁止在各页面/组件中散落魔数。
// 本文件是后端权威值 backend/src/config/limits.js 的前端镜像，
// 漂移由 backend/test/limits.test.js 自动校验（改任一侧测试即红）。
//
// 文件/图片上传没有固定大小上限：唯一约束是磁盘剩余空间，
// 上传前通过 GET /api/disk-space 实时查询并预检（见 utils/uploadHelpers.js）。

export const MAX_CLIPBOARD_LENGTH = 10000; // 单条剪贴板字符数上限
export const MAX_CATEGORY_LENGTH = 32; // 单个剪贴板分类名长度上限

// 剪贴板历史保留条数的「默认值」。该上限可由后端 `MAX_CLIPBOARD_HISTORY` 环境变量覆盖，
// 因此前端真正生效的值以 `/api/server-info` 下发的 `maxClipboardHistory` 为准，
// 这里只是请求完成前的兑底值。
export const DEFAULT_MAX_CLIPBOARD_HISTORY = 50;
