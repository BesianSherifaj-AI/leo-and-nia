"""Check Linux creations without loading them into host libraries or executing code."""
import ast
import hashlib
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import struct
import threading
import time
import zlib


MAX_BYTES = 12_000_000
MAX_TRIANGLES = 60_000
INPUT_TRIANGLES = 160_000
MAX_TEXTURE = 2048
MAX_FILES = 300
MAX_DISK = 1_000_000_000
HEX = re.compile(r"[0-9a-f]{64}\Z")
PNG = b"\x89PNG\r\n\x1a\n"
MESH = b"EGM1"
U32 = struct.Struct("<I")
VEC = struct.Struct("<fff")
MIME = {
    "mesh": "application/octet-stream", "png": "image/png", "jpeg": "image/jpeg",
    "wav": "audio/wav", "ogg": "audio/ogg", "py": "text/plain",
}


class AssetError(ValueError):
    """A checked refusal safe to show to the author."""


def require(condition, message):
    if not condition:
        raise AssetError(message)


def checked_number(n):
    return type(n) in (int, float) and -1e9 <= n <= 1e9


def numbers(v, count, message):
    require(isinstance(v, (list, tuple)) and len(v) == count and all(map(checked_number, v)), message)
    return tuple(v)


def integer(value, lower, upper, message="Invalid GLB integer."):
    require(type(value) is int and lower <= value <= upper, message)
    return value


def item(items, index, message="GLB index is outside its list."):
    return items[integer(index, 0, len(items) - 1, message)]


def name_and_ext(path):
    require(isinstance(path, str) and 0 < len(path) <= 512 and not re.search(r"[\x00-\x1f\\]", path),
            "Use a file path under /drive/world.")
    p = PurePosixPath(path)
    require(len(p.parts) >= 2 and ".." not in p.parts and
            (p.parts[0] == "world" or p.parts[:3] == ("/", "drive", "world")),
            "Use a file path under /drive/world.")
    return p.stem[:40], p.suffix.lower()


def text_file(raw, what):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeError:
        raise AssetError(what + " must be UTF-8.") from None
    require("\0" not in text, what + " contains a NUL byte.")
    return text


def png_image(raw):
    require(raw.startswith(PNG), "Invalid PNG signature.")
    pos, fields, idat, palette, alpha, ended = 8, None, [], None, None, False
    while pos + 12 <= len(raw):
        size, kind = struct.unpack_from(">I4s", raw, pos)
        end = pos + size + 12
        require(end <= len(raw), "Truncated PNG chunk.")
        data = raw[pos + 8:end - 4]
        require(zlib.crc32(raw[pos + 4:end - 4]) == struct.unpack_from(">I", raw, end - 4)[0],
                "Invalid PNG chunk checksum.")
        require(fields or kind == b"IHDR", "PNG must start with IHDR.")
        if kind == b"IHDR":
            require(fields is None and size == 13, "Invalid PNG header length.")
            fields = struct.unpack(">IIBBBBB", data)
            w, h, depth, mode, comp, filt, interlace = fields
            allowed = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8), 4: (8, 16), 6: (8, 16)}
            require(0 < w <= MAX_TEXTURE and 0 < h <= MAX_TEXTURE, "PNG exceeds 2048 pixels on a side.")
            require(depth in allowed.get(mode, ()) and comp == filt == interlace == 0,
                    "Use a non-interlaced PNG with a standard color format.")
        elif kind == b"PLTE":
            require(not idat and palette is None and mode not in (0, 4) and size % 3 == 0 and
                    3 <= size <= (3 * (1 << depth) if mode == 3 else 768), "Invalid PNG palette.")
            palette = data
        elif kind == b"tRNS":
            require(not idat and alpha is None and
                    (mode == 3 and palette and 0 < size <= len(palette) // 3 or
                     mode == 0 and size == 2 or mode == 2 and size == 6), "Invalid PNG transparency.")
            alpha = data
        elif kind == b"IDAT":
            require((not idat or not ended) and len(idat) < 16384, "Invalid PNG image chunk order.")
            idat.append(data)
        elif kind == b"IEND":
            require(size == 0 and end == len(raw), "Unexpected bytes after PNG.")
            break
        else:
            require(kind[:1].islower(), "Unsupported critical PNG chunk.")
        if idat and kind != b"IDAT":
            ended = True
        pos = end
    else:
        raise AssetError("PNG has no end chunk.")
    require(idat and (mode != 3 or palette), "PNG is missing pixels or a palette.")
    row = 1 + (w * depth * {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[mode] + 7) // 8
    maximum = row * h
    decoder = zlib.decompressobj()
    pixels = decoder.decompress(b"".join(idat), maximum + 1)
    require(len(pixels) == maximum and decoder.eof and not decoder.unused_data,
            "PNG pixel stream exceeds or disagrees with its dimensions.")
    require(all(v < 5 for v in pixels[::row]), "Invalid PNG row filter.")

    def chunk(tag, body):
        return struct.pack(">I", len(body)) + tag + body + struct.pack(">I", zlib.crc32(tag + body))

    out = PNG + chunk(b"IHDR", struct.pack(">IIBBBBB", *fields))
    if palette:
        out += chunk(b"PLTE", palette)
    if alpha:
        out += chunk(b"tRNS", alpha)
    return out + chunk(b"IDAT", b"".join(idat)) + chunk(b"IEND", b""), w, h


def jpeg_image(raw):
    require(raw.startswith(b"\xff\xd8"), "Invalid JPEG signature.")
    parts, pos, dims, components, scans = [raw[:2]], 2, None, {}, 0
    quant, huff, progressive = set(), set(), False
    supported = {0xc0, 0xc1, 0xc2, 0xc4, 0xda, 0xdb, 0xdd, 0xfe, *range(0xe0, 0xf0)}
    while pos + 2 <= len(raw):
        start = pos
        require(raw[pos] == 0xff, "Invalid JPEG marker.")
        while pos < len(raw) and raw[pos] == 0xff:
            pos += 1
        require(pos < len(raw), "Truncated JPEG marker.")
        marker = raw[pos]
        pos += 1
        if marker == 0xd9:
            require(dims and scans and pos == len(raw), "Unexpected JPEG end or trailing bytes.")
            parts.append(b"\xff\xd9")
            return b"".join(parts), *dims
        require(marker in supported and pos + 2 <= len(raw), "Unsupported JPEG marker.")
        size = struct.unpack_from(">H", raw, pos)[0]
        end = pos + size
        require(size >= 2 and end <= len(raw), "Truncated JPEG segment.")
        data = raw[pos + 2:end]
        if marker in (0xc0, 0xc1, 0xc2):
            require(not dims and len(data) >= 6, "Invalid JPEG frame.")
            depth, h, w, count = struct.unpack_from(">BHHB", data)
            require(depth == 8 and count in (1, 3) and len(data) == 6 + 3 * count,
                    "Use an 8-bit grayscale or RGB JPEG.")
            require(0 < w <= MAX_TEXTURE and 0 < h <= MAX_TEXTURE, "JPEG exceeds 2048 pixels on a side.")
            for cid, subsample, table in struct.iter_unpack("BBB", data[6:]):
                require(cid not in components and 1 <= subsample // 16 <= 4 and
                        1 <= subsample % 16 <= 4 and table <= 3, "Invalid JPEG component.")
                components[cid] = table
            dims = w, h
            progressive = marker == 0xc2
        if marker == 0xdb:
            at = 0
            while at < len(data):
                code = data[at]
                width = 64 * (1 + (code >> 4))
                require(code >> 4 in (0, 1) and code % 16 <= 3 and at + 1 + width <= len(data),
                        "Invalid JPEG quantization table.")
                quant.add(code % 16)
                at += 1 + width
            require(at > 0, "JPEG quantization table is empty.")
        if marker == 0xc4:
            at = 0
            while at < len(data):
                code = data[at]
                require(code >> 4 in (0, 1) and code % 16 <= 3 and at + 17 <= len(data),
                        "Invalid JPEG Huffman table.")
                counts = data[at+1:at+17]
                symbols, open_codes = sum(counts), 1
                for n in counts:
                    open_codes = 2 * open_codes - n
                    require(open_codes >= 0, "JPEG Huffman codes exceed their space.")
                require(0 < symbols <= 256 and at + 17 + symbols <= len(data), "Truncated JPEG Huffman table.")
                huff.add(code)
                at += 17 + symbols
            require(at > 0, "JPEG Huffman table is empty.")
        if marker == 0xdd:
            require(len(data) == 2, "Invalid JPEG restart interval.")
        if marker <= 0xdd:
            parts.append(raw[start:end])
        if marker == 0xda:
            scans += 1
            count = data[0] if data else 0
            require(scans <= 64 and dims and 0 < count <= len(components) and len(data) == 4 + count * 2 and
                    all(cid in components for cid in data[1:1 + count * 2:2]), "Invalid JPEG scan.")
            first, final, successive = data[-3:]
            require((0 <= first <= final <= 63 and (first or final == 0) and (not first or count == 1) and
                     successive // 16 <= 13 and successive % 16 <= 13) if progressive else
                    (first, final, successive) == (0, 63, 0), "Invalid JPEG spectral selection.")
            for cid, codes in zip(data[1:1 + count * 2:2], data[2:1 + count * 2:2]):
                require(components[cid] in quant and (first or codes // 16 in huff) and
                        (not final or 16 + codes % 16 in huff), "Missing JPEG scan table.")
            scan = end
            while True:
                split = raw.find(b"\xff", scan)
                require(split >= 0 and split + 1 < len(raw), "Truncated JPEG scan data.")
                following = raw[split + 1]
                if following == 0xff:
                    scan = split + 1
                elif following == 0 or 0xd0 <= following <= 0xd7:
                    scan = split + 2
                else:
                    require(split > end, "Empty JPEG scan data.")
                    parts.append(raw[end:split])
                    end = split
                    break
        pos = end
    raise AssetError("JPEG has no end marker.")


def image(raw, format):
    if format == "png":
        return png_image(raw)
    return jpeg_image(raw)


def wav(raw):
    require(len(raw) >= 44 and raw[:4] == b"RIFF" and raw[8:12] == b"WAVE" and
            U32.unpack_from(raw, 4)[0] + 8 == len(raw), "Invalid WAV length or header.")
    pos, fmt, pcm, duration = 12, None, None, None
    while pos + 8 <= len(raw):
        tag, n = struct.unpack_from("<4sI", raw, pos)
        end = pos + 8 + n
        require(end + n % 2 <= len(raw), "Truncated WAV chunk.")
        if tag == b"fmt ":
            require(fmt is None and n in (16, 18), "Invalid WAV format chunk.")
            fmt = raw[pos+8:pos+24]
            codec, channels, rate, byte_rate, stride, bits = struct.unpack("<HHIIHH", fmt)
            require(codec == 1 and channels in (1, 2) and 8000 <= rate <= 96000 and bits in (8, 16, 24, 32) and
                    stride == channels * (bits // 8) and byte_rate == stride * rate, "Use mono or stereo PCM WAV.")
        if tag == b"data":
            require(fmt and pcm is None and n > 0 and n % stride == 0, "Invalid WAV samples.")
            duration = n / byte_rate
            require(duration <= 30, "WAV lasts %.2f seconds. Limit 30." % duration)
            pcm = raw[pos+8:end]
        pos = end + n % 2
    require(pos == len(raw) and pcm, "WAV has no complete data chunk.")
    body = b"WAVEfmt " + U32.pack(16) + fmt + b"data" + U32.pack(len(pcm)) + pcm + (b"\0" if len(pcm) % 2 else b"")
    return b"RIFF" + U32.pack(len(body)) + body, duration


def ogg_crc_table():
    for i in range(256):
        r = i << 24
        for _ in range(8):
            r = ((r << 1) ^ (0x04c11db7 if r & 0x80000000 else 0)) & 0xffffffff
        yield r


OGG_CRC = tuple(ogg_crc_table())


def ogg(raw):
    pos, sequence, serial, granule, last, codec, headers, packet = 0, 0, None, 0, 0, None, 0, bytearray()
    decoded = 0
    while pos + 27 <= len(raw):
        require(sequence < 4096, "Too many Ogg pages.")
        magic, version, flags, point, stream, current, checksum, count = struct.unpack_from("<4sBBqIIIB", raw, pos)
        start = pos + 27 + count
        require(magic == b"OggS" and version == 0 and flags <= 7 and count and start <= len(raw), "Invalid Ogg page.")
        lacing = raw[pos+27:start]
        end = start + sum(lacing)
        require(end <= len(raw) and point >= -1 and (point == -1 or point >= granule) and
                (serial is None or serial == stream) and current == sequence and
                bool(flags & 2) == (sequence == 0) and bool(flags & 1) == bool(packet), "Invalid Ogg page sequence.")
        crc = 0
        for byte in raw[pos:pos+22] + b"\0" * 4 + raw[pos+26:end]:
            crc = ((crc << 8) & 0xffffffff) ^ OGG_CRC[(crc >> 24) ^ byte]
        require(crc == checksum, "Invalid Ogg page checksum.")
        serial = stream
        for n in lacing:
            packet.extend(raw[start:start+n])
            require(len(packet) <= 256 * 1024, "Ogg packet exceeds 256 KB.")
            start += n
            if n == 255:
                continue
            if headers == 0:
                if packet.startswith(b"OpusHead"):
                    require(len(packet) == 19 and packet[8] == 1 and packet[9] in (1, 2) and packet[18] == 0,
                            "Use mono or stereo Ogg Opus.")
                    codec, rate, skip = "opus", 48000, struct.unpack_from("<H", packet, 10)[0]
                elif packet.startswith(b"\x01vorbis"):
                    require(len(packet) == 30 and packet[7:11] == b"\0" * 4 and packet[11] in (1, 2) and packet[29] == 1,
                            "Use mono or stereo Ogg Vorbis.")
                    codec, rate, skip = "vorbis", U32.unpack_from(packet, 12)[0], 0
                    require(8000 <= rate <= 96000 and 6 <= packet[28] % 16 <= packet[28] // 16 <= 13,
                            "Invalid Ogg Vorbis sample rate or block size.")
                    max_block = (1 << (packet[28] // 16)) // 2
                else:
                    raise AssetError("Use Ogg Vorbis or Ogg Opus.")
            elif headers == 1:
                require(packet.startswith(b"OpusTags" if codec == "opus" else b"\x03vorbis"), "Missing Ogg comment header.")
            elif headers == 2 and codec == "vorbis":
                require(packet.startswith(b"\x05vorbis"), "Missing Ogg Vorbis setup packet.")
            else:
                require(packet and (codec == "opus" or not packet[0] & 1), "Invalid Ogg audio packet.")
                if codec == "opus":
                    config, code = packet[0] >> 3, packet[0] & 3
                    per_frame = (120, 240, 480, 960)[config%4] if config >= 16 else (
                        (480, 960)[config%2] if config >= 12 else (480, 960, 1920, 2880)[config%4])
                    frames = 1 if code == 0 else (2 if code < 3 else packet[1] & 63 if len(packet) >= 2 else 0)
                    samples = frames * per_frame
                    require(0 < samples <= 5760, "Invalid Ogg Opus packet duration.")
                    decoded += samples
                    require(decoded <= rate*30 + skip + 5760, "Ogg Opus audio exceeds 30 seconds.")
                else:
                    decoded += max_block
                    require(decoded <= rate*40 + max_block*2, "Ogg Vorbis has too many audio frames for a 30-second creation.")
                last += 1
                require(last <= 30000, "Too many Ogg audio packets.")
            headers += 1
            packet.clear()
        if point >= 0:
            granule = point
        if flags & 4:
            require(not packet and end == len(raw) and point == granule and last and codec and
                    skip < granule <= min(skip + rate * 30, decoded), "Ogg must contain up to 30 seconds of audio in one stream.")
            return raw, (granule - skip) / rate
        pos = end
        sequence += 1
    raise AssetError("Ogg has no complete end-of-stream page.")


def color(value):
    result = numbers(value, len(value) if isinstance(value, (list, tuple)) else 0, "Invalid vertex color.")
    require(len(result) in (3, 4) and all(0 <= v <= 1 for v in result), "Colors must be between 0 and 1.")
    return result[:3]


WHITE = (1, 1, 1)
NO_UV = (0, 0)


def face3(points, colors=None, uv=None):
    return tuple(zip(points, colors or (WHITE,) * 3, uv or (NO_UV,) * 3))


def index_obj(t, size, optional=False):
    if optional and not t:
        return None
    require(re.fullmatch(r"-?[0-9]{1,8}", t), "Invalid OBJ face index.")
    i = int(t)
    return integer(i - 1 if i > 0 else size + i if i < 0 else -1, 0, size-1,
                   "OBJ face refers to a missing vertex, texture coordinate or normal.")


def obj(raw):
    require(len(raw) <= 10 * 1024 * 1024, "OBJ text exceeds 10 MB.")
    verts, uvs, normals, faces = [], [], 0, []
    for line in text_file(raw, "OBJ").splitlines():
        require(len(line) <= 4096, "OBJ line exceeds 4096 characters.")
        words = line.split("#", 1)[0].split()
        if not words:
            continue
        tag, *fields = words
        if tag == "v":
            require(len(verts) < 180000 and len(fields) in (3, 4, 6, 7), "Invalid or excessive OBJ vertices.")
            v = numbers(tuple(map(float, fields)), len(fields), "Invalid OBJ vertex coordinates.")
            position = tuple(x / v[3] for x in v[:3]) if len(v) == 4 and v[3] else v[:3]
            require(len(v) != 4 or v[3], "OBJ homogeneous vertex has zero weight.")
            verts.append((numbers(position, 3, "OBJ coordinate is outside the supported range."),
                          color(v[3:]) if len(v) >= 6 else WHITE))
        elif tag == "vt":
            require(len(uvs) < 180000 and len(fields) in (1, 2, 3), "Invalid or excessive OBJ UV coordinates.")
            uvs.append(numbers(tuple(map(float, fields)), len(fields), "Invalid OBJ UV coordinates."))
        elif tag == "vn":
            require(normals < 180000, "Too many OBJ normals.")
            numbers(tuple(map(float, fields)), 3, "Invalid OBJ normal.")
            normals += 1
        elif tag == "f":
            require(3 <= len(fields) <= 64 and len(faces) + len(fields) - 2 <= INPUT_TRIANGLES,
                    "OBJ faces exceed the allowed polygon size or 160000 input triangles.")
            part = []
            for spec in fields:
                bits = spec.split("/")
                require(1 <= len(bits) <= 3, "Invalid OBJ face reference.")
                v = index_obj(bits[0], len(verts))
                if len(bits) > 1:
                    index_obj(bits[1], len(uvs), True)
                if len(bits) > 2:
                    index_obj(bits[2], normals, True)
                part.append((*verts[v], NO_UV))
            faces.extend((part[0], part[i], part[i+1]) for i in range(1, len(part)-1))
        elif tag.startswith("map_") or tag in {"mtllib", "call", "csh", "shadow_obj", "trace_obj"}:
            raise AssetError("OBJ external links are forbidden. Use self-contained GLB for textures.")
        elif tag not in {"o", "g", "s", "usemtl"}:
            raise AssetError("Unsupported OBJ record.")
    return faces, None, None


def stl(raw, limit=INPUT_TRIANGLES):
    faces = []
    encoded = U32.unpack_from(raw, 80)[0] if len(raw) >= 84 else 0
    if encoded and len(raw) == 84 + encoded * 50:
        require(encoded <= limit, f"STL exceeds {limit} input triangles.")
        header = raw[:80]
        offset = header.find(b"COLOR=")
        default = tuple(c / 255 for c in header[offset+6:offset+9]) if 0 <= offset <= 70 else WHITE
        for values in struct.iter_unpack("<12fH", memoryview(raw)[84:]):
            numbers(values[:12], 12, "Invalid STL coordinates or normal.")
            code = values[12]
            if offset >= 0:
                col = default if code & 0x8000 else tuple((code >> shift & 31) / 31 for shift in (0, 5, 10))
            else:
                col = tuple((code >> shift & 31) / 31 for shift in (10, 5, 0)) if code & 0x8000 else WHITE
            faces.append(face3([(x, z, -y) for x, y, z in zip(values[3:12:3], values[4:12:3], values[5:12:3])],
                               (col,) * 3))
        return faces, None, None
    state, points, solid = "solid", [], False
    for line in text_file(raw, "ASCII STL").splitlines():
        require(len(line) <= 4096, "STL line exceeds 4096 characters.")
        words = line.split()
        if not words:
            continue
        tag, *fields = words
        if state == "solid" and tag == "solid":
            solid, state = True, "facet"
        elif state == "facet" and tag == "facet" and fields and fields[0] == "normal":
            numbers(tuple(map(float, fields[1:])), 3, "Invalid STL normal.")
            state = "outer"
        elif state == "outer" and words == ["outer", "loop"]:
            state, points = "vertex", []
        elif state == "vertex" and tag == "vertex" and len(points) < 3:
            x, y, z = numbers(tuple(map(float, fields)), 3, "Invalid STL vertex.")
            points.append((x, z, -y))
        elif state == "vertex" and words == ["endloop"] and len(points) == 3:
            state = "endfacet"
        elif state == "endfacet" and words == ["endfacet"]:
            require(len(faces) < limit, f"STL exceeds {limit} input triangles.")
            faces.append(face3(points))
            state = "facet"
        elif state == "facet" and tag == "endsolid":
            state = "solid"
        else:
            raise AssetError("Invalid STL facet sequence or binary length.")
    require(solid and state == "solid", "Incomplete ASCII STL.")
    return faces, None, None


def no_duplicates(entries):
    obj = {}
    for key, val in entries:
        require(key not in obj, "GLB JSON has a duplicate key.")
        obj[key] = val
    return obj


def glb_lists(raw):
    require(len(raw) >= 20 and struct.unpack_from("<4sII", raw) == (b"glTF", 2, len(raw)), "Invalid GLB version or file length.")
    size, tag = struct.unpack_from("<I4s", raw, 12)
    end = 20 + size
    require(tag == b"JSON" and end <= len(raw) and size % 4 == 0 and 0 < size <= 1024 * 1024, "Invalid GLB JSON chunk length.")
    root = json.loads(raw[20:end].decode("utf-8"), object_pairs_hook=no_duplicates,
                      parse_constant=lambda v: require(False, "Invalid GLB numeric value."))
    require(isinstance(root, dict) and isinstance(root.get("asset"), dict) and root["asset"].get("version") == "2.0",
            "Only GLB version 2 is supported.")
    if end < len(raw):
        require(end + 8 <= len(raw), "Truncated GLB binary chunk header.")
        size, tag = struct.unpack_from("<I4s", raw, end)
        require(tag == b"BIN\0" and size % 4 == 0 and end + 8 + size == len(raw), "Invalid GLB binary chunk length.")
        data = memoryview(raw)[end+8:]
    else:
        data = memoryview(b"")
    pending = [(root, 0)]
    while pending:
        value, depth = pending.pop()
        require(depth <= 30, "GLB JSON is too deeply nested.")
        if isinstance(value, dict):
            require("uri" not in value and not value.get("extensions") and not value.get("extensionsRequired"),
                    "GLB references external data or an unsupported extension.")
            pending.extend((child, depth + 1) for child in value.values())
        elif isinstance(value, list):
            pending.extend((child, depth + 1) for child in value)
        elif type(value) in (int, float):
            require(checked_number(value), "GLB contains a non-finite or excessive number.")
    return root, data


IDENTITY = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)


def multiply(a, b):
    return tuple(sum(a[k*4+row] * b[col*4+k] for k in range(4)) for col in range(4) for row in range(4))


def transform(m, v):
    return numbers(tuple(m[i]*v[0] + m[i+4]*v[1] + m[i+8]*v[2] + m[i+12] for i in range(3)),
                   3, "Transformed GLB coordinate is outside the supported range.")


def determinant(m):
    return (m[0] * (m[5]*m[10] - m[6]*m[9]) - m[4] * (m[1]*m[10] - m[2]*m[9]) +
            m[8] * (m[1]*m[6] - m[2]*m[5]))


def node_matrix(node):
    if "matrix" in node:
        m = numbers(node["matrix"], 16, "Invalid GLB node matrix.")
        require(not any(k in node for k in ("translation", "rotation", "scale")) and
                (m[3], m[7], m[11], m[15]) == (0, 0, 0, 1), "GLB requires an affine node matrix.")
        return m
    a, b, c = numbers(node.get("scale", (1, 1, 1)), 3, "Invalid GLB scale.")
    t = numbers(node.get("translation", (0, 0, 0)), 3, "Invalid GLB translation.")
    x, y, z, w = numbers(node.get("rotation", (0, 0, 0, 1)), 4, "Invalid GLB rotation.")
    norm = math.sqrt(x*x + y*y + z*z + w*w)
    require(abs(1-norm) <= .01, "GLB rotation is not a unit quaternion.")
    x, y, z, w = x / norm, y / norm, z / norm, w / norm
    return (a*(1-2*(y*y+z*z)), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
            b*2*(x*y-z*w), b*(1-2*(x*x+z*z)), b*2*(y*z+x*w), 0,
            c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*(x*x+y*y)), 0, *t, 1)


def glb(raw):
    root, data = glb_lists(raw)

    def records(key, limit):
        v = root.get(key, [])
        require(isinstance(v, list) and len(v) <= limit and all(isinstance(x, dict) for x in v),
                "GLB has an invalid or excessive " + key + " list.")
        return v

    buffers = records("buffers", 1)
    require(len(buffers) == 1, "GLB needs one embedded buffer.")
    used = integer(buffers[0].get("byteLength"), max(1, len(data)-3), len(data), "Invalid GLB buffer byte length.")
    views, accessors = records("bufferViews", 4096), records("accessors", 4096)
    meshes, mats = records("meshes", 1024), records("materials", 1024)
    nodes, scenes = records("nodes", 8192), records("scenes", 32)
    textures, pictures = records("textures", 32), records("images", 32)
    require(not root.get("animations") and not root.get("skins"), "Bring a static GLB with animation disabled.")
    view_data = []
    for view in views:
        integer(view.get("buffer"), 0, 0)
        offset = integer(view.get("byteOffset", 0), 0, used)
        length = integer(view.get("byteLength"), 1, used-offset, "GLB buffer view exceeds its buffer.")
        stride = integer(view["byteStride"], 4, 252) if "byteStride" in view else None
        require(stride is None or stride % 4 == 0, "Invalid GLB buffer stride.")
        view_data.append((offset, length, stride))
    checked = []
    components = {5120: ("b", 1, 127), 5121: ("B", 1, 255), 5122: ("h", 2, 32767),
                  5123: ("H", 2, 65535), 5125: ("I", 4, 4294967295), 5126: ("f", 4, None)}
    for acc in accessors:
        require("sparse" not in acc, "Sparse GLB accessors are unsupported.")
        start, length, stride = item(view_data, acc.get("bufferView"))
        kind, code = acc.get("type"), acc.get("componentType")
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}.get(kind)
        require(width and code in components, "Unsupported GLB accessor type.")
        symbol, step, divisor = components[code]
        packed = width * step
        stride = stride or packed
        offset = integer(acc.get("byteOffset", 0), 0, length)
        count = integer(acc.get("count"), 1, INPUT_TRIANGLES * 3)
        norm = acc.get("normalized", False)
        require(type(norm) is bool and (not norm or code in (5120, 5121, 5122, 5123)) and stride >= packed and
                stride % step == offset % step == (start+offset) % step == 0 and offset + (count-1)*stride + packed <= length,
                "GLB accessor exceeds its buffer or has invalid alignment.")
        checked.append((start+offset, count, stride, struct.Struct("<" + symbol * width), width, code, divisor if norm else None))

    def reader(i, width, types, length=None):
        start, count, stride, fmt, actual, code, divisor = item(checked, i)
        require(actual in width and code in types and (length is None or count == length), "GLB attribute has inconsistent type or length.")

        def read(index):
            values = fmt.unpack_from(data, start + stride * integer(index, 0, count-1, "GLB triangle index exceeds vertices."))
            return tuple(max(-1, v / divisor) for v in values) if divisor else values

        return count, read

    parents, matrix = {}, []
    for i, node in enumerate(nodes):
        matrix.append(node_matrix(node))
        kids = node.get("children", [])
        require(isinstance(kids, list) and len(kids) <= len(nodes) and "skin" not in node and "weights" not in node,
                "Invalid GLB node children or animated mesh.")
        for j in kids:
            j = integer(j, 0, len(nodes)-1)
            require(j != i and j not in parents, "GLB nodes have a cycle or multiple parents.")
            parents[j] = i
    root_nodes = [i for i in range(len(nodes)) if i not in parents]
    seen, pending = set(), [(i, IDENTITY, 0) for i in root_nodes]
    if nodes:
        while pending:
            i, m, depth = pending.pop()
            require(depth <= 64 and i not in seen, "GLB node chain is too deep or contains a cycle.")
            seen.add(i)
            pending.extend((j, m, depth+1) for j in nodes[i].get("children", []))
        require(len(seen) == len(nodes), "GLB node graph contains a cycle.")
    if scenes:
        for scene in scenes:
            roots = scene.get("nodes", [])
            require(isinstance(roots, list) and len(roots) <= len(nodes), "GLB scene has invalid roots.")
            indices = [integer(i, 0, len(nodes)-1) for i in roots]
            require(len(set(indices)) == len(indices) and all(i not in parents for i in indices), "GLB scene repeats or nests root nodes.")
        root_nodes = item(scenes, root.get("scene", 0)).get("nodes", [])

    loaded, texture_format, texture_bytes, image_id = [], None, None, None
    for node_id in root_nodes:
        pending.append((node_id, IDENTITY, 0))
    while pending:
        i, outer, _ = pending.pop()
        node = nodes[i]
        m = numbers(multiply(outer, matrix[i]), 16, "GLB node transform exceeds the supported range.")
        pending.extend((j, m, 0) for j in node.get("children", []))
        if "mesh" not in node:
            continue
        model = item(meshes, node["mesh"])
        prims = model.get("primitives")
        require(isinstance(prims, list) and 0 < len(prims) <= 512, "Invalid GLB mesh primitives.")
        for prim in prims:
            require(isinstance(prim, dict) and prim.get("mode", 4) == 4 and not prim.get("targets"),
                    "GLB needs static triangle primitives.")
            attrs = prim.get("attributes")
            require(isinstance(attrs, dict), "GLB mesh is missing attributes.")
            n, at = reader(attrs.get("POSITION"), (3,), (5126,))
            if "indices" in prim:
                length, vi = reader(prim["indices"], (1,), (5121, 5123, 5125))
            else:
                length, vi = n, lambda j: (j,)
            require(length % 3 == 0 and len(loaded) + length//3 <= INPUT_TRIANGLES,
                    "GLB has incomplete triangles or exceeds 160000 input triangles.")
            material = item(mats, prim["material"]) if "material" in prim else {}
            pbr = material.get("pbrMetallicRoughness", {})
            require(isinstance(pbr, dict), "Invalid GLB material.")
            base = color(numbers(pbr.get("baseColorFactor", (1, 1, 1, 1)), 4, "Invalid GLB base color."))
            cols = reader(attrs["COLOR_0"], (3, 4), (5126, 5121, 5123), n)[1] if "COLOR_0" in attrs else None
            uv = None
            if "baseColorTexture" in pbr:
                info = pbr["baseColorTexture"]
                require(isinstance(info, dict) and info.get("texCoord", 0) == 0, "Use TEXCOORD_0 for the GLB color texture.")
                texture = item(textures, info.get("index"))
                index = texture.get("source")
                source = item(pictures, index)
                if index != image_id:
                    require(image_id is None, "Use one embedded color atlas for the GLB.")
                    image_id = index
                    o, size, stride = item(view_data, source.get("bufferView"))
                    texture_format = {"image/png": "png", "image/jpeg": "jpeg"}.get(source.get("mimeType"))
                    require(texture_format and stride is None, "GLB color texture must be embedded PNG or JPEG.")
                    texture_bytes, _, _ = image(bytes(data[o:o+size]), texture_format)
                uv = reader(attrs.get("TEXCOORD_0"), (2,), (5126, 5121, 5123), n)[1]
            elif texture_bytes is not None or any("baseColorTexture" in mat.get("pbrMetallicRoughness", {}) for mat in mats):
                raise AssetError("Give every GLB part the same color atlas, or export only vertex and material colors.")
            order = (0, 2, 1) if determinant(m) < 0 else (0, 1, 2)
            for start in range(0, length, 3):
                face = []
                for v in order:
                    j = vi(start+v)[0]
                    col = tuple(a*b for a, b in zip(base, color(cols(j)))) if cols else base
                    face.append((transform(m, numbers(at(j), 3, "Invalid GLB vertex.")), col,
                                 numbers(uv(j), 2, "Invalid GLB texture coordinate.") if uv else NO_UV))
                loaded.append(tuple(face))
    return loaded, texture_format, texture_bytes


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def geometry(faces, format, texture):
    require(faces, "The model has no triangles.")
    low, high = [math.inf] * 3, [-math.inf] * 3
    visible = []
    for face in faces:
        a, b, c = (v[0] for v in face)
        normal = cross(tuple(b[i]-a[i] for i in range(3)), tuple(c[i]-a[i] for i in range(3)))
        area = math.hypot(*normal) / 2
        if not area:
            continue
        visible.append((face, area))
        for point in (a, b, c):
            for axis, value in enumerate(point):
                low[axis] = min(low[axis], value)
                high[axis] = max(high[axis], value)
    require(visible, "The model has no non-degenerate triangles.")
    span = max(b-a for a, b in zip(low, high))
    require(1e-9 < span <= 2e9, "Model has no measurable size.")
    center = tuple((a+b)/2 for a, b in zip(low, high))
    bounds = tuple((b-a)/span for a, b in zip(low, high))
    normalized, edges, volume, area = [], {}, 0., 0.
    for face, surface in visible:
        points = [tuple((p[i]-center[i])/span for i in range(3)) for p, _, _ in face]
        a, b, c = points
        area += surface / (span*span)
        volume += sum(x*y for x, y in zip(a, cross(b, c))) / 6
        a, b, c = (tuple(round(v, 7) for v in xyz) for xyz in points)
        for left, right in ((a, b), (b, c), (c, a)):
            key = (left, right) if left < right else (right, left)
            edges[key] = edges.get(key, 0) + (1 if left < right else -1)
        normalized.append((points, face))
    closed = abs(volume) > 1e-14 and not any(edges.values())
    count = min(MAX_TRIANGLES, len(normalized))
    # Preserve the bounds as well as coverage when uniformly sampling large meshes.
    keep = {i*len(normalized)//count for i in range(count)}
    if count < len(normalized):
        extremes = set()
        for axis in range(3):
            extremes.add(min(range(len(normalized)), key=lambda j: min(p[axis] for p in normalized[j][0])))
            extremes.add(max(range(len(normalized)), key=lambda j: max(p[axis] for p in normalized[j][0])))
        add = extremes - keep
        for j in sorted(keep - extremes, reverse=True)[:len(add)]:
            keep.remove(j)
        keep.update(add)
    texture = texture or b""
    result = bytearray(struct.pack("<4sIII", MESH, count, {"png": 1, "jpeg": 2}.get(format, 0), len(texture)))
    vertex = struct.Struct("<fffBBBBff") if texture else struct.Struct("<fffBBBB")
    for idx in sorted(keep):
        points, face = normalized[idx]
        for point, (_, rgb, uv) in zip(points, face):
            channels = (*[round(x*255) for x in rgb], 255)
            result.extend(vertex.pack(*point, *channels, *uv) if texture else vertex.pack(*point, *channels))
    result.extend(texture)
    return bytes(result), {"kind": "mesh", "format": "mesh", "bounds": bounds, "volume": abs(volume) if closed else None,
                           "surface": area, "sourceSize": span, "triangles": count}


def validate(path, raw):
    name, ext = name_and_ext(path)
    require(isinstance(raw, bytes) and 0 < len(raw) <= MAX_BYTES, "Use a nonempty file up to 12 MB.")
    try:
        if ext in (".glb", ".obj", ".stl"):
            clean, metadata = geometry(*{".glb": glb, ".obj": obj, ".stl": stl}[ext](raw))
            if ext == ".stl":
                metadata["sourceSize"] *= .001
        elif ext in (".png", ".jpg", ".jpeg"):
            fmt = "png" if ext == ".png" else "jpeg"
            clean, w, h = image(raw, fmt)
            metadata = {"kind": "image", "format": fmt, "width": w, "height": h}
        elif ext in (".wav", ".ogg"):
            clean, duration = (wav if ext == ".wav" else ogg)(raw)
            metadata = {"kind": "audio", "format": ext[1:], "duration": duration}
        elif ext == ".py":
            source = text_file(raw, "Python source").replace("\r\n", "\n").replace("\r", "\n")
            require(len(source.encode("utf-16-le")) <= 64000 and source.count("\n") < 400,
                    "Python file limit is 400 lines and 32000 characters.")
            ast.parse(source, filename="<world program>")
            clean = source.encode("utf-8")
            metadata = {"kind": "program", "format": "py", "source": source}
            name = name[:37] + ".py"
        else:
            raise AssetError("Use GLB, OBJ, STL, PNG, JPG, WAV, OGG or Python.")
    except AssetError:
        raise
    except SyntaxError as exc:
        raise AssetError("Python syntax error on line " + str(exc.lineno or 1) + ".") from None
    except (ValueError, TypeError, OverflowError, RecursionError, KeyError, ZeroDivisionError, struct.error, zlib.error):
        raise AssetError("Malformed " + ext[1:].upper() + " file.") from None
    require(len(clean) <= MAX_BYTES, "Validated asset exceeds the 12 MB limit.")
    return clean, {"name": name, **metadata}


def validate_print_stl(path, raw):
    """Check the file here. Model needs the original millimetres and axes for its solid checks."""
    name, ext = name_and_ext(path)
    require(ext == ".stl", "The printer needs an STL file in millimetres.")
    require(isinstance(raw, bytes) and 0 < len(raw) <= 4_000_000, "Use a nonempty STL up to 4 MB.")
    try:
        faces, _, _ = stl(raw, limit=20_000)
    except AssetError:
        raise
    except (ValueError, OverflowError):
        raise AssetError("Invalid number in ASCII STL.") from None
    require(faces, "The STL has no triangles.")
    return name


def validate_indicator(path, raw):
    """Only the two numeric operating points and their revision may leave the desk."""
    require(name_and_ext(path)[1] == ".json", "Use the indicator result in a .json file.")
    require(0 < len(raw) <= 4096, "Use a nonempty indicator result up to 4096 bytes.")
    try:
        result = json.loads(text_file(raw, "Indicator result"), object_pairs_hook=no_duplicates)
    except (ValueError, RecursionError):
        raise AssetError("Invalid indicator JSON.") from None
    require(isinstance(result, dict), "Invalid indicator JSON.")
    require("error" not in result, "Indicator ngspice solve failed.")
    require(result.keys() == {"netlistHash", "rOhm", "ngspice", "open", "closed"},
            "Use the complete JSON written by indicator.py.")
    require(isinstance(result["netlistHash"], str) and HEX.fullmatch(result["netlistHash"]),
            "Invalid indicator netlist hash.")
    require(checked_number(result["rOhm"]) and result["rOhm"] > 0, "Invalid indicator R1.")
    require(isinstance(result["ngspice"], str) and re.fullmatch(r"[0-9]+(?:\.[0-9]+)*", result["ngspice"]),
            "Invalid ngspice version.")
    for state in ("open", "closed"):
        point = result[state]
        require(isinstance(point, dict) and point.keys() == {"ledA", "supplyA", "n1V", "n2V"}
                and all(checked_number(v) and v >= 0 for v in point.values()),
                f"Indicator has a missing or invalid {state} current or voltage.")
    return result


def validate_export(path, raw):
    require(name_and_ext(path)[1] in {".glb", ".png"}, "Export needs a .glb or .png path.")
    validate(path, raw)


def mime_for(data):
    signatures = ((MESH, "mesh"), (PNG, "png"), (b"\xff\xd8", "jpeg"), (b"RIFF", "wav"), (b"OggS", "ogg"))
    return MIME[next((f for s, f in signatures if data.startswith(s)), "py")]


def used_hashes(state):
    """Read references from an already loaded state, including stored things."""
    if not isinstance(state, dict):
        return set()
    things = list(state.get("things") or [])
    grid = state.get("grid") or {}
    for entry in (grid.get("stores") or {}).values():
        things.extend(entry.get("things") or [])
    for entry in state.get("bin") or []:
        original = (entry.get("data") or {}).get("obj")
        if original:
            things.append(original)
    refs = set()
    for t in things:
        if isinstance(t, dict):
            for field in ("made", "madeSound", "madeTexture"):
                v = t.get(field)
                if isinstance(v, dict) and isinstance(v.get("hash"), str) and HEX.fullmatch(v["hash"]):
                    refs.add(v["hash"])
    refs.update(key for key in (state.get("madeAssets") or {}) if HEX.fullmatch(key))
    return refs


class MadeStore:
    def __init__(self, root):
        self.root = Path(root)
        self._lock = threading.Lock()
        self._pending = {}

    def put(self, path, raw, used=None):
        data, asset = validate(path, raw)
        key = hashlib.sha256(data).hexdigest()
        with self._lock:
            self.root.mkdir(parents=True, exist_ok=True)
            dst = self.root / key
            require(not dst.is_symlink(), "Invalid asset store entry.")
            now = time.monotonic()
            self._pending = {h: t for h, t in self._pending.items() if now-t < 120}
            if not dst.is_file():
                old = []
                for f in self.root.iterdir():
                    if HEX.fullmatch(f.name) and not f.is_symlink() and f.is_file():
                        info = f.stat()
                        old.append((info.st_mtime_ns, f, info.st_size))
                count, total = len(old), sum(size for _, _, size in old)
                if callable(used):
                    used = used() if count >= MAX_FILES or total + len(data) > MAX_DISK else None
                eligible = [] if used is None else sorted((e for e in old if e[1].name not in used and e[1].name not in self._pending))
                evict = []
                for _, f, size in eligible:
                    if count < MAX_FILES and total + len(data) <= MAX_DISK:
                        break
                    evict.append(f)
                    count, total = count-1, total-size
                require(count < MAX_FILES and total + len(data) <= MAX_DISK,
                        "The creation store is full. All removable space is in use or reserved.")
                temp = self.root / (key + ".pending")
                try:
                    with temp.open("xb") as file:
                        file.write(data)
                    for f in evict:
                        f.unlink()
                    os.replace(temp, dst)
                finally:
                    temp.unlink(missing_ok=True)
            self._pending[key] = now
        return {**asset, "hash": key, "bytes": len(data)}

    def get(self, key):
        if not isinstance(key, str) or not HEX.fullmatch(key):
            raise FileNotFoundError
        p = self.root / key
        with self._lock:
            if p.is_symlink() or not p.is_file() or p.stat().st_size > MAX_BYTES:
                raise FileNotFoundError
            data = p.read_bytes()
        return mime_for(data), data
