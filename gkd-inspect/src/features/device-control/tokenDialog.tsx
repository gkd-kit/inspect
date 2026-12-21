import { NInput } from 'naive-ui';
import { dialog } from '@/shared/services/feedback';
import type { RequestToken } from './deviceAuth';

export const requestDeviceToken: RequestToken = (origin, invalid, signal) =>
  new Promise((resolve, reject) => {
    let value = '';
    const cancel = () => reject(new DOMException('取消连接', 'AbortError'));
    const abort = () => {
      cancel();
      modal.destroy();
    };
    const modal = dialog.create({
      title: invalid ? 'Token 无效' : '输入设备 Token',
      showIcon: false,
      content: () => (
        <div class="flex flex-col gap-3">
          <div class="break-all font-mono">{origin}</div>
          <NInput
            type="password"
            showPasswordOn="click"
            placeholder="从 GKD「工具 → 外部调用」复制"
            inputProps={{ autocomplete: 'off' }}
            onUpdateValue={(text) => {
              value = text.trim();
            }}
            onKeydown={(event) => {
              if (event.key === 'Enter' && value) {
                resolve(value);
                modal.destroy();
              }
            }}
          />
        </div>
      ),
      positiveText: '连接',
      negativeText: '取消',
      onPositiveClick() {
        if (!value) return false;
        resolve(value);
      },
      onAfterLeave() {
        signal.removeEventListener('abort', abort);
        cancel();
      },
    });
    signal.addEventListener('abort', abort, { once: true });
  });
