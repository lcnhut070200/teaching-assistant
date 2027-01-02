// IV (12 bytes), authentication tag (16 bytes), AES-256-GCM ciphertext.
// The caller never reads the private staging file before successful exit.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createReadStream, createWriteStream } from "node:fs";

const [, , action, input, output] = process.argv;
const key = Buffer.concat(await Array.fromAsync(process.stdin));
if (key.length !== 32) throw Error("Expected a 32-byte key");
const options = { flags: "wx", mode: 0o600 };
if (action === "seal") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  await pipeline(createReadStream(input), cipher,
    createWriteStream(output, { ...options, start: 28 }));
  const file = await open(output, "r+");
  try {
    await file.write(Buffer.concat([iv, cipher.getAuthTag()]), 0, 28, 0);
    await file.sync();
  } finally {
    await file.close();
  }
} else if (action === "open") {
  const source = await open(input);
  const header = Buffer.alloc(28);
  try {
    if ((await source.read(header)).bytesRead !== 28) throw Error("Truncated");
  } finally {
    await source.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key, header.subarray(0, 12));
  decipher.setAuthTag(header.subarray(12));
  await pipeline(createReadStream(input, { start: 28 }), decipher,
    createWriteStream(output, options));
} else {
  throw Error("Unknown action");
}
