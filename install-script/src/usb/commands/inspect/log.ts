export function inspectStep<T>(label: string, action: () => T): T {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  console.error(`[usb inspect] 開始 ${label}`);
  try {
    const result = action();
    console.error(`[usb inspect] 完了 ${label} (${elapsed()} ms)`);
    return result;
  } catch (error) {
    console.error(`[usb inspect] 失敗 ${label} (${elapsed()} ms)`);
    throw error;
  }
}
