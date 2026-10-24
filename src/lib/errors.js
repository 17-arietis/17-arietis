export const fail = (status, message) =>
  Object.assign(new Error(message), { status });

export function publicError(error) {
  const status = error.status || 500;
  return {
    status,
    message:
      status >= 500 && status !== 503
        ? "服务暂时不可用，请稍后重试"
        : error.message,
  };
}
