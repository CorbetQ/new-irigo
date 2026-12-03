"""Prepare and attach an APK v2 signature without giving the CI runner a private key."""

import argparse
import base64
import hashlib
import json
from pathlib import Path
import struct
import subprocess

CHUNK = 1024 * 1024
MAGIC = b"APK Sig Block 42"
ALGORITHM = 0x0103  # RSA PKCS#1 v1.5 with SHA-256, supported from Android API 24.
V2_BLOCK = 0x7109871A


def u32(value):
    return struct.pack("<I", value)


def u64(value):
    return struct.pack("<Q", value)


def element(data):
    return u32(len(data)) + data


def zip_sections(data):
    tail = max(0, len(data) - 65_557)
    eocd_offset = data.rfind(b"PK\x05\x06", tail)
    if eocd_offset < 0 or len(data) - eocd_offset < 22:
        raise ValueError("Invalid APK ZIP end record")
    eocd = data[eocd_offset:]
    disk, cd_disk, count_disk, count, size, offset, comment_size = struct.unpack_from("<HHHHIIH", eocd, 4)
    if disk or cd_disk or count_disk != count or len(eocd) != 22 + comment_size or offset + size != eocd_offset:
        raise ValueError("Unexpected APK ZIP directory")
    block_start = offset
    if offset >= 32 and data[offset - 16:offset] == MAGIC:
        block_size = struct.unpack_from("<Q", data, offset - 24)[0]
        block_start = offset - block_size - 8
        if block_start < 0 or struct.unpack_from("<Q", data, block_start)[0] != block_size:
            raise ValueError("Invalid previous APK signing block")
    normalized = eocd[:16] + u32(block_start) + eocd[20:]
    return block_start, offset, eocd_offset, normalized


def content_digest(data):
    start, cd, end, eocd = zip_sections(data)
    segments = (memoryview(data)[:start], memoryview(data)[cd:end], memoryview(eocd))
    chunk_count = sum((len(segment) + CHUNK - 1) // CHUNK for segment in segments)
    digest = hashlib.sha256(b"\x5a" + u32(chunk_count))
    for segment in segments:
        for i in range(0, len(segment), CHUNK):
            chunk = segment[i:i + CHUNK]
            per_chunk = hashlib.sha256(b"\xa5" + u32(len(chunk)))
            per_chunk.update(chunk)
            digest.update(per_chunk.digest())
    return digest.hexdigest()


def manifest(apk):
    return {"apkSha256": hashlib.sha256(apk).hexdigest(), "contentSha256": content_digest(apk)}


def sign(record, certificate, key, password_file):
    digest = bytes.fromhex(record["contentSha256"])
    if len(digest) != 32:
        raise ValueError("Invalid SHA-256 digest")
    der = subprocess.check_output(["openssl", "x509", "-in", str(certificate), "-outform", "DER"])
    pub_pem = subprocess.check_output(["openssl", "x509", "-in", str(certificate), "-pubkey", "-noout"])
    pub_der = subprocess.check_output(["openssl", "pkey", "-pubin", "-outform", "DER"], input=pub_pem)
    signed_data = element(element(u32(ALGORITHM) + element(digest))) + element(element(der)) + element(b"")
    command = ["openssl", "dgst", "-sha256", "-sign", str(key)]
    if password_file:
        command.extend(["-passin", f"file:{password_file}"])
    signature = subprocess.check_output(command, input=signed_data)
    signer = element(signed_data) + element(element(u32(ALGORITHM) + element(signature))) + element(pub_der)
    return element(element(signer))


def attach(data, record):
    if manifest(data) != {key: record[key] for key in ("apkSha256", "contentSha256")}:
        raise ValueError("The APK does not match the offline signature")
    start, cd, end, eocd = zip_sections(data)
    v2 = base64.b64decode(record["signature"], validate=True)
    pair = u64(len(v2) + 4) + u32(V2_BLOCK) + v2
    block_size = u64(len(pair) + 24)
    block = block_size + pair + block_size + MAGIC
    eocd = eocd[:16] + u32(start + len(block)) + eocd[20:]
    return data[:start] + block + data[cd:end] + eocd


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    digest = commands.add_parser("digest")
    digest.add_argument("apk", type=Path)
    signer = commands.add_parser("sign")
    signer.add_argument("digest", type=Path)
    signer.add_argument("certificate", type=Path)
    signer.add_argument("private_key", type=Path)
    signer.add_argument("--password-file", type=Path)
    signer.add_argument("--run-id", type=int, required=True)
    signer.add_argument("--commit", required=True)
    signed = commands.add_parser("attach")
    signed.add_argument("apk", type=Path)
    signed.add_argument("record", type=Path)
    signed.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.command == "digest":
        print(json.dumps(manifest(args.apk.read_bytes())))
    elif args.command == "sign":
        record = json.loads(args.digest.read_text())
        record["signature"] = base64.b64encode(sign(record, args.certificate, args.private_key, args.password_file)).decode()
        record["runId"] = args.run_id
        record["commit"] = args.commit
        print(json.dumps(record, indent=2))
    else:
        record = json.loads(args.record.read_text())
        args.output.write_bytes(attach(args.apk.read_bytes(), record))


if __name__ == "__main__":
    main()
