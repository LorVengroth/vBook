import { IMAGE_RE } from "./tree";
export function dataURLBlob(url: string): Blob {
  const match =
    /^data:image\/(webp|jpeg|png|gif|bmp|avif|x-icon|vnd\.microsoft\.icon);base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(
      url,
    );
  if (!match)
    throw Error("Unsupported image data. Use PNG, JPEG, WebP or GIF.");
  return new Blob([Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0))], {
    type: "image/" + match[1].toLowerCase(),
  });
}
export function blobDataURL(blob: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });
}
export async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw Error("Invalid image file");
  if (file.type === "image/gif" && file.size < 1.5 * 1024 * 1024)
    return blobDataURL(file);
  const src = await blobDataURL(file);
  const img = await new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(Error("Cannot decode image."));
    i.src = src;
  });
  let w = img.naturalWidth || img.width || 800,
    h = img.naturalHeight || img.height || 600;
  if (w > 1400) {
    h = Math.round((h * 1400) / w);
    w = 1400;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable.");
  ctx.drawImage(img, 0, 0, w, h);
  let url = canvas.toDataURL("image/webp", 0.82);
  if (!url.startsWith("data:image/webp"))
    url = canvas.toDataURL("image/jpeg", 0.82);
  dataURLBlob(url);
  return url;
}
export function imageExtension(type: string) {
  return (
    {
      "image/webp": "webp",
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/gif": "gif",
      "image/bmp": "bmp",
      "image/avif": "avif",
      "image/x-icon": "ico",
      "image/vnd.microsoft.icon": "ico",
    } as Record<string, string>
  )[type];
}
export async function gitSHA(bytes: Uint8Array): Promise<string> {
  const head = new TextEncoder().encode("blob " + bytes.byteLength + "\0");
  const full = new Uint8Array(head.length + bytes.byteLength);
  full.set(head);
  full.set(bytes, head.length);
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-1", full)),
    (x) => x.toString(16).padStart(2, "0"),
  ).join("");
}
export function toBase64(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x6000)
    out += btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000)));
  return out;
}
export async function embedImage(src: string, signal?: AbortSignal) {
  const match = IMAGE_RE.exec(src);
  if (!match) return src;
  const r = await fetch(src, { cache: "no-store", signal });
  if (!r.ok) throw Error("Cannot export image: " + src);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if ((await gitSHA(bytes)) !== match[1])
    throw Error("Image version mismatch.");
  const type =
    match[2] === "jpg"
      ? "image/jpeg"
      : match[2] === "ico"
        ? "image/x-icon"
        : "image/" + match[2];
  return blobDataURL(new Blob([bytes], { type }));
}
