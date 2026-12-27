// Validate the bytes independently of the file input, MIME header and suffix.
export function imageHeaderMatches(
  key: string,
  type: string | undefined,
  bytes: Uint8Array,
) {
  if (bytes.length < 16) return false;
  const prefix = Buffer.from(bytes.subarray(0, 16)).toString("hex");
  switch (key.split(".").pop()?.toLowerCase()) {
    case "jpg":
    case "jpeg":
      return type === "image/jpeg" && prefix.startsWith("ffd8ff");
    case "png":
      return (
        type === "image/png" &&
        prefix.startsWith("89504e470d0a1a0a0000000d49484452")
      );
    case "tiff":
    case "tif":
      return (
        type === "image/tiff" &&
        /^(49492a00|4d4d002a|49492b00|4d4d002b)/.test(prefix)
      );
    case "webp":
      return (
        type === "image/webp" && /^52494646[0-9a-f]{8}57454250/.test(prefix)
      );
    default:
      return false;
  }
}
