/**
 * base64 ↔ 바이트. 네이티브 다리(안드로이드 Capacitor)로 이미지·파일을 주고받을 때 쓴다.
 * 브라우저·Node 공통 전역(atob·btoa)만 쓰고, 큰 버퍼는 조각으로 나눠 변환한다.
 */

const CHUNK = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK)
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
