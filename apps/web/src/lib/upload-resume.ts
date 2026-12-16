export function uploadResume(file: File, onProgress: (fraction: number | null) => void, onUploaded: () => void) {
  return new Promise<Response>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/resumes");
    request.timeout = 120_000;
    request.upload.onprogress = (event) => onProgress(event.lengthComputable ? event.loaded / event.total : null);
    request.upload.onload = onUploaded;
    request.onerror = request.ontimeout = request.onabort = () => reject(new Error("Upload interrupted"));
    request.onload = () => {
      if (request.status === 0) {
        reject(new Error("Upload interrupted"));
        return;
      }
      resolve(new Response(request.responseText, { status: request.status }));
    };
    const body = new FormData();
    body.set("file", file);
    request.send(body);
  });
}
