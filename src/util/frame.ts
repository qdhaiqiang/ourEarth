/**
 * 让出一帧，用于把长任务切片并回报进度。
 *
 * 隐藏标签页里 Chrome 完全不触发 rAF（不只是降到 1 次/秒），所以这里必须同时挂
 * 定时器兜底，并在页面不可见时直接跳过等待——否则用户切走标签后装配会永久停住。
 */
export function nextFrame(): Promise<void> {
  if (typeof window === 'undefined' || document.hidden || !('requestAnimationFrame' in window)) {
    return Promise.resolve();
  }
  return new Promise((res) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      res();
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 120);
  });
}
