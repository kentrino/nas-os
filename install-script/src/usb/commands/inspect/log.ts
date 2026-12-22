export async function inspectStep<T>(label: string, action: () => T | Promise<T>): Promise<T> {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  console.error(`[usb inspect] 開始 ${label}`);
  try {
    const result = await action();
    console.error(`[usb inspect] 完了 ${label} (${elapsed()} ms)`);
    return result;
  } catch (error) {
    console.error(`[usb inspect] 失敗 ${label} (${elapsed()} ms)`);
    throw error;
  }
}
