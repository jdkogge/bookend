// A picture that was pasted or dropped, without downloading it first:
// a copied picture, or a picture's address.
//
//   pastedImage(event.clipboardData)  → a File, an address, or null (just text)
//   await fetchImage(address)         → a File; throws an Error in plain words
//
// Getting an address is the only time the app asks another website for
// anything. It happens only when a teacher pastes one, it sends nothing
// about them or their students (no cookies, no page it came from), and the
// picture is then kept in the app, so it works offline and can't disappear.

const PICTURE_NAME = /\.(hei[cf]|png|jpe?g|gif|webp)$/i;
const isAddress = (text) => /^(https?:\/\/|data:image\/)\S+$/i.test(text);

export function pastedImage(data) {
  const text = (data?.getData("text/plain") ?? "").trim();
  // Text copied from Word or a spreadsheet also brings a picture of itself:
  // that's still text.
  if (text && !isAddress(text)) return null;
  const file = [...(data?.files ?? [])].find((f) => f.type.startsWith("image/") || PICTURE_NAME.test(f.name));
  if (file) return file;
  if (text) return text;
  // A picture copied or dragged as a piece of a web page.
  const html = data?.getData("text/html");
  const src = html ? new DOMParser().parseFromString(html, "text/html").querySelector("img")?.getAttribute("src") ?? "" : "";
  return isAddress(src) ? src : null;
}

export async function fetchImage(address) {
  let blob;
  try {
    const response = await fetch(address, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(15000) });
    if (!response.ok) throw new Error(String(response.status));
    blob = await response.blob();
  } catch {
    throw new Error("That website doesn’t let the app get its picture. Right-click the picture there, choose Copy Image, and paste it here instead.");
  }
  if (!blob.type.startsWith("image/")) throw new Error("That address is a web page, not a picture. Right-click the picture there, choose Copy Image, and paste it here instead.");
  return new File([blob], "picture", { type: blob.type });
}
