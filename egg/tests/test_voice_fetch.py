"""Installer contract tests use temporary files and fake HTTP streams only."""
from pathlib import Path
import hashlib
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from tts import fetch


class Response:
    def __init__(self,data,status=200,headers=None,fail_after=None):
        self.data=data
        self.status=status
        self.headers=headers or {}
        self.offset=0
        self.fail_after=fail_after

    def __enter__(self):
        return self

    def __exit__(self,*args):
        return False

    def read(self,size):
        if self.fail_after is not None and self.offset>=self.fail_after:
            raise OSError("interrupted test stream")
        end=min(len(self.data),self.offset+size)
        if self.fail_after is not None:
            end=min(end,self.fail_after)
        result=self.data[self.offset:end]
        self.offset=end
        return result

    def getcode(self):
        return self.status


class FetchTests(unittest.TestCase):
    def setUp(self):
        work=Path(__file__).resolve().parents[2]/"work"
        work.mkdir(exist_ok=True)
        self.tmp=tempfile.TemporaryDirectory(dir=work)
        self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)

    def test_http_resume_checks_range_and_hash(self):
        data=bytes(range(251))*3000
        size=len(data)
        digest=hashlib.sha256(data).hexdigest()
        dst=self.path/"model.bin"
        calls=[]

        def interrupted(request,timeout):
            calls.append((request,timeout))
            return Response(data,status=200,fail_after=256*1024)

        with patch.object(fetch,"urlopen",interrupted):
            with self.assertRaisesRegex(OSError,"interrupted"):
                fetch._download("https://official.invalid/model",dst,size,digest,None,"model.bin")
        part=dst.with_name(dst.name+".part")
        self.assertEqual(part.stat().st_size,256*1024)

        offset=part.stat().st_size

        def resumed(request,timeout):
            self.assertEqual(request.get_header("Range"),f"bytes={offset}-")
            self.assertEqual(timeout,60)
            return Response(data[offset:],status=206,
                            headers={"Content-Range":f"bytes {offset}-{size-1}/{size}"})

        updates=[]
        with patch.object(fetch,"urlopen",resumed):
            fetch._download("https://official.invalid/model",dst,size,digest,
                            lambda name,done,total:updates.append((name,done,total)),"model.bin")
        fetch.verify(dst,size,digest)
        self.assertFalse(part.exists())
        self.assertEqual(updates[-1],("model.bin",size,size))

    def test_server_ignoring_range_restarts_without_appending(self):
        data=b"bounded content"
        dst=self.path/"model.bin"
        part=dst.with_name(dst.name+".part")
        part.write_bytes(b"stale prefix")
        (part.with_name(part.name+".json")).write_text(
            '{"source": "https://official.invalid/model", "bytes": 15, '
            '"sha256": "'+hashlib.sha256(data).hexdigest()+'"}',encoding="utf-8")
        with patch.object(fetch,"urlopen",lambda request,timeout:Response(data,status=200)):
            fetch._download("https://official.invalid/model",dst,len(data),
                             hashlib.sha256(data).hexdigest(),None,"model.bin")
        self.assertEqual(dst.read_bytes(),data)

    def test_install_progress_and_existing_file_preservation(self):
        root=self.path/"voice"
        bundle=root.parent/"voice-pack"
        source=bundle/"fixture"/"fresh.bin"
        source.parent.mkdir(parents=True)
        source.write_bytes(b"new voice bytes")
        root.mkdir()
        (root/"fixture").mkdir()
        (root/"fixture"/"keep.bin").write_bytes(b"host file stays")
        files={
            "fixture/fresh.bin":(source.stat().st_size,hashlib.sha256(source.read_bytes()).hexdigest()),
            "fixture/keep.bin":(14,hashlib.sha256(b"host file stays").hexdigest()),
        }
        progress=[]
        with patch.object(fetch,"FILES",files),patch.object(fetch,"HOSTS",{"fixture":"https://official.invalid/"}),\
             patch.object(fetch,"LABELS",{"fixture":"Fixture"}),patch.object(fetch,"GRAPHS",()),\
             patch.object(fetch,"BUNDLE",bundle):
            info=fetch.offer(root,bundle=bundle)
            fetch.install(root,bundle=bundle,token=info["token"],
                          progress=lambda *row:progress.append(row))
        self.assertEqual((root/"fixture"/"fresh.bin").read_bytes(),b"new voice bytes")
        self.assertEqual((root/"fixture"/"keep.bin").read_bytes(),b"host file stays")
        self.assertEqual(progress[-1],("fixture/fresh.bin",len(b"new voice bytes"),len(b"new voice bytes")))
        self.assertFalse((root/".download").exists())

    def test_changed_offer_is_rejected_before_io(self):
        root=self.path/"voice"
        bundle=root.parent/"voice-pack"
        (bundle/"fixture").mkdir(parents=True)
        source=bundle/"fixture"/"fresh.bin"
        source.write_bytes(b"voice")
        with patch.object(fetch,"FILES",{"fixture/fresh.bin":(5,hashlib.sha256(b"voice").hexdigest())}),\
             patch.object(fetch,"HOSTS",{"fixture":"https://official.invalid/"}),\
             patch.object(fetch,"LABELS",{"fixture":"Fixture"}),patch.object(fetch,"GRAPHS",()):
            with self.assertRaisesRegex(ValueError,"sources changed"):
                fetch.install(root,bundle=bundle,token="old")

    def test_second_process_cannot_enter_install_lock(self):
        lock=self.path/"voice.install.lock"
        script="\n".join((
            "import sys",
            "from pathlib import Path",
            "sys.path.insert(0,sys.argv[1])",
            "from tts.fetch import _install_lock",
            "try:",
            "    with _install_lock(Path(sys.argv[2])):",
            "        print('acquired')",
            "except RuntimeError:",
            "    print('busy')",
        ))
        with fetch._install_lock(lock):
            result=subprocess.run([sys.executable,"-X","utf8","-c",script,
                                   str(Path(__file__).resolve().parents[1]),str(lock)],
                                  capture_output=True,text=True,timeout=8)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertEqual(result.stdout.strip(),"busy")


if __name__=="__main__":
    unittest.main()
