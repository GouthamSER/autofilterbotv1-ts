/**
 * Keeps the database compatible with the Python bot, which stores a compact
 * (legacy, pre-file_reference) file_id: <iiqq type, dc, media_id, access_hash>.
 */

export const FileType = { video: 4, document: 5, audio: 9 } as const;

const WEB_LOCATION_FLAG = 1 << 24;
const FILE_REFERENCE_FLAG = 1 << 25;

function rleEncode(data: Buffer): Buffer {
  const out: number[] = [];
  let zeros = 0;
  for (const byte of data) {
    if (byte === 0) {
      zeros++;
    } else {
      if (zeros) {
        out.push(0, zeros);
        zeros = 0;
      }
      out.push(byte);
    }
  }
  if (zeros) out.push(0, zeros);
  return Buffer.from(out);
}

function rleDecode(data: Buffer): Buffer {
  const out: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (data[i] === 0 && i + 1 < data.length) {
      const count = data[++i]!;
      for (let k = 0; k < count; k++) out.push(0);
    } else {
      out.push(data[i]!);
    }
  }
  return Buffer.from(out);
}

export function packFileId(type: number, dcId: number, mediaId: bigint, accessHash: bigint): string {
  const buf = Buffer.alloc(24);
  buf.writeInt32LE(type, 0);
  buf.writeInt32LE(dcId, 4);
  buf.writeBigInt64LE(BigInt.asIntN(64, mediaId), 8);
  buf.writeBigInt64LE(BigInt.asIntN(64, accessHash), 16);
  return rleEncode(Buffer.concat([buf, Buffer.from([22, 4])])).toString("base64url");
}

/** Convert a Bot API file_id (document/video/audio) to the compact form. */
export function unpackBotFileId(botFileId: string): { fileId: string; fileRef: string } {
  const data = rleDecode(Buffer.from(botFileId, "base64url"));
  const version = data[data.length - 1]!;
  const body = data.subarray(0, data.length - (version < 4 ? 1 : 2));

  const rawType = body.readInt32LE(0);
  const dcId = body.readInt32LE(4);
  const type = rawType & ~(WEB_LOCATION_FLAG | FILE_REFERENCE_FLAG);
  if (rawType & WEB_LOCATION_FLAG) throw new Error("web file_id not supported");

  let pos = 8;
  let fileRef: Buffer = Buffer.alloc(0);
  if (rawType & FILE_REFERENCE_FLAG) {
    // TL "bytes": 1 or 4 byte length header, padded to 4 bytes
    let len = body[pos]!;
    let header = 1;
    if (len === 254) {
      len = body.readUIntLE(pos + 1, 3);
      header = 4;
    }
    fileRef = body.subarray(pos + header, pos + header + len);
    pos += Math.ceil((header + len) / 4) * 4;
  }

  const mediaId = body.readBigInt64LE(pos);
  const accessHash = body.readBigInt64LE(pos + 8);
  return { fileId: packFileId(type, dcId, mediaId, accessHash), fileRef: fileRef.toString("base64url") };
}
