/** Base64 of the text in UTF-8. */
export const toBase64 = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)));
export const fromBase64 = (encoded: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
