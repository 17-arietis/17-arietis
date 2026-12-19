export async function uploadFile(file, prepare, onProgress = () => {}) {
  const upload = await prepare({
    name: file.name, size: file.size, type: file.type,
  });
  if (upload.error) throw new Error(upload.error);
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", upload.url);
    for (const [name, value] of Object.entries(upload.headers))
      xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        onProgress(Math.round(event.loaded / event.total * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("上传失败，请重试。"));
    };
    xhr.onerror = () => reject(new Error("无法连接存储服务，请检查网络和存储跨域配置。"));
    xhr.timeout = upload.expiresIn * 1000;
    xhr.ontimeout = () => reject(new Error("上传超时，请重试。"));
    xhr.send(file);
  });
  return upload.ticket;
}
