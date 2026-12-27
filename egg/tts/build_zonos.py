"""Build the official CPU tools and the private transport from verified archives."""
from pathlib import Path, PurePosixPath
import hashlib
import json
import os
import subprocess
from zipfile import ZipFile

VS = Path("C:/Program Files (x86)/Microsoft Visual Studio/2022/BuildTools")
TARGETS = ("spk-encoder-cli", "voice-pipe", "zonos3-cli")


def extract(archive, dest, prefixes):
    with ZipFile(archive) as z:
        for f in z.infolist():
            parts = PurePosixPath(f.filename).parts[1:]
            if not parts or f.is_dir() or not "/".join(parts).startswith(prefixes):
                continue
            file = dest.joinpath(*parts)
            if not file.resolve().is_relative_to(dest.resolve()):
                raise ValueError("Source path outside voice build")
            file.parent.mkdir(parents=True, exist_ok=True)
            data = z.read(f)
            if not file.exists() or file.read_bytes() != data:
                file.write_bytes(data)


def prepare(root):
    src = root / "zsrc"
    base = src / "servers/ggml"
    extract(root / "zonos-src.zip", src, ("servers/ggml/", "model/src/zonos3/registries/", "LICENSE"))
    extract(root / "ggml.zip", base / "ggml", ("",))
    # CPU needs neither the server's Rust normalization and HTTP services nor GPU patches.
    cmake = base / "CMakeLists.txt"
    body = cmake.read_text(encoding="utf8").split("# --- HTTP server")[0]
    body = body[:body.index("find_package(Git REQUIRED)")] + body[body.index("set(GGML_BUILD_TESTS"):]
    body += """
add_executable(voice-pipe src/voice_pipe.cpp)
target_link_libraries(voice-pipe PRIVATE zonos3 zonos3-audio)
target_include_directories(voice-pipe PRIVATE vendor)
"""
    cmake.write_text(body, encoding="utf8", newline="\n")
    code = base / "src"
    main = code / "main.cpp"
    text = main.read_text(encoding="utf8")
    text = text[:text.index("// zonos3-cli <model.gguf> --request")] + text[text.index("int main(int argc"):]
    text = "\n".join(x for x in text.splitlines() if not x.startswith('#include "server/'))
    main.write_text(text.replace("return request_prompt_main(argc, argv);", "return 1;"), encoding="utf8", newline="\n")
    # This branch references a Metal-only operator absent in pristine CPU ggml.
    zac = code / "zac.cpp"
    text = zac.read_text(encoding="utf8")
    text = text[:text.index("        if (rc.m.use_conv1d) {")] + text[text.index("        auto * padded = ggml_pad_ext(ctx, x, 0, 0, left"):]
    zac.write_text(text, encoding="utf8", newline="\n")
    encoder = code / "zac-encoder.cpp"
    text = encoder.read_text(encoding="utf8")
    encoder.write_text("\n".join("        m.use_conv1d = false;" if "ggml_conv_1d_implicit(" in line else line
                                 for line in text.splitlines()), encoding="utf8", newline="\n")
    (code / "voice_pipe.cpp").write_bytes(Path(__file__).with_name("voice_pipe.cpp").read_bytes())


def build(root):
    root = Path(root).resolve()
    out = root / "zbuild"
    receipt = out / "verified-build.json"
    inputs = [Path(__file__),Path(__file__).with_name("voice_pipe.cpp"),root/"zonos-src.zip",root/"ggml.zip"]
    outputs = [out/(name+".exe") for name in TARGETS]
    def hashes():
        manifest = {}
        for path in inputs + outputs:
            with path.open("rb") as stream:
                manifest[path.name] = hashlib.file_digest(stream,"sha256").hexdigest()
        return manifest
    try:
        if json.loads(receipt.read_text(encoding="utf8")) == hashes():
            print("ZONOS3 CPU programs verified")
            return
    except (OSError,ValueError):
        pass
    vc = VS / "VC/Auxiliary/Build/vcvars64.bat"
    cm = VS / "Common7/IDE/CommonExtensions/Microsoft/CMake"
    if not vc.is_file() or not (cm / "CMake/bin/cmake.exe").is_file():
        raise FileNotFoundError("ZONOS needs VS Build Tools 2022, MSVC x64 and C++ CMake tools. "
                                "Shqip and the old voices can still run.")
    prepare(root)
    out.mkdir(exist_ok=True)
    ninja = cm / "Ninja/ninja.exe"
    # Some managed Windows sessions hang even on Ninja's first subprocess.
    probe = out / "test.ninja"
    probe.write_text("rule check\n  command = cmd.exe /d /c echo built\nbuild print: check\n")
    try:
        subprocess.run([ninja, "-f", probe.name], cwd=out, check=True, timeout=6, capture_output=True)
        generator = "Ninja"
    except (OSError, subprocess.SubprocessError):
        generator = "NMake Makefiles"
        print("Ninja cannot run its build probe. Using Visual Studio NMake.",flush=True)
    folder = "znmake" if generator != "Ninja" else "zninja"
    env = dict(os.environ, TEMP=str(out), TMP=str(out))
    script = out / "build.cmd"
    script.write_text(f'''@echo off
call "{vc}" || exit /b 1
set "PATH={cm / 'CMake/bin'};{ninja.parent};%PATH%"
set "CL=/utf-8 /bigobj"
cmake -G "{generator}" -S zsrc/servers/ggml -B {folder} -DCMAKE_BUILD_TYPE=Release -DCMAKE_TRY_COMPILE_CONFIGURATION=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_AVX2=ON -DGGML_AVX512=OFF -DGGML_OPENMP=OFF || exit /b 1
cmake --build {folder} --target {" ".join(TARGETS)} {"--parallel 6" if generator == "Ninja" else ""}
''', encoding="ascii")
    subprocess.run(["cmd.exe", "/d", "/c", "zbuild\\build.cmd"], cwd=root, env=env, check=True, timeout=1800)
    for name in TARGETS:
        exe = name + ".exe"
        staged = out / (exe + ".new")
        staged.write_bytes((root / folder / exe).read_bytes())
        staged.replace(out / exe)
    receipt.write_text(json.dumps(hashes(),indent=2)+"\n",encoding="utf8",newline="\n")
