import { describe, test, expect } from 'vitest';
import { formatFileSize, checkDiskSpace } from '../src/utils/uploadHelpers';

describe('formatFileSize', () => {
  test('formats zero bytes', () => {
    expect(formatFileSize(0)).toBe('0 B');
  });

  test('formats kilobytes', () => {
    expect(formatFileSize(1024)).toBe('1.0 KB');
  });

  test('formats megabytes', () => {
    expect(formatFileSize(1024 * 1024)).toBe('1.0 MB');
  });
});

describe('checkDiskSpace', () => {
  test('accepts files that fit in the remaining space', () => {
    expect(checkDiskSpace({ size: 100 }, 1000)).toBeNull();
  });

  test('rejects files larger than the remaining space with both sizes in the message', () => {
    const message = checkDiskSpace({ size: 1024 }, 512);
    expect(message).toContain('当前剩余空间');
    expect(message).toContain(formatFileSize(1024));
    expect(message).toContain(formatFileSize(512));
  });

  test('does not block when the remaining space is unknown', () => {
    expect(checkDiskSpace({ size: 100 }, undefined)).toBeNull();
    expect(checkDiskSpace({ size: 100 }, null)).toBeNull();
  });
});
