"""Usage: ANDROID_HOME=... python tests/verify-apks.py arm64.apk x86_64.apk [--demo]"""
import hashlib, os, re, struct, subprocess, sys, tempfile, zipfile
from pathlib import Path

sdk=Path(os.environ['ANDROID_HOME'])
tools=sdk/'build-tools'/'36.0.0'
required={'libreactnative.so','libhermes.so','libfbjni.so','libjsi.so',
          'libc++_shared.so','libappmodules.so','libexpo-modules-core.so'}
def check(path,abi,machine,triple):
    ndk=next((sdk/'ndk').glob(f'*/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/{triple}/24'))
    system={f.name for f in ndk.glob('*.so')}
    sig=subprocess.check_output([tools/'apksigner','verify','--verbose','--print-certs',path],text=True)
    for scheme in ('v2','v3'):
        assert re.search(f'Verified using {scheme} .*: true',sig)
    cert=re.search(r'Signer #1 certificate SHA-256 digest: (\w+)',sig)[1]
    subprocess.run([tools/'zipalign','-c','-P','16','4',path],check=True)
    print(path,abi,'signature v2/v3 OK, zipalign -P 16 OK, certificate',cert)
    with zipfile.ZipFile(path) as z,tempfile.TemporaryDirectory() as td:
        assert not z.testzip()
        files=[n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so')]
        assert {n.split('/')[1] for n in files}=={abi}
        names={Path(n).name for n in files}
        assert len(names)==len(files) and required<=names
        for name in sorted(files):
            data=z.read(name)
            assert data[:6]==b'\x7fELF\x02\x01' and struct.unpack_from('<HH',data,16)==(3,machine)
            off=struct.unpack_from('<Q',data,32)[0]
            size,n=struct.unpack_from('<HH',data,54)
            headers=[struct.unpack_from('<IIQQQQQQ',data,off+i*size) for i in range(n)]
            loads=[h for h in headers if h[0]==1]
            assert loads and all(h[-1]>=16384 and (h[2]-h[3])%16384==0 for h in loads),name
            temp=Path(td)/'library.so'
            temp.write_bytes(data)
            dynamic=subprocess.check_output(['readelf','-d',temp],text=True)
            needed=set(re.findall(r'\(NEEDED\).*?\[(.*?)\]',dynamic))
            assert not needed-names-system,(name,needed-names-system)
            print(name,'ELF LOAD min',min(h[-1] for h in loads))
        js=z.read('assets/index.android.bundle')
        sheet=Path(__file__).resolve().parents[1]/'assets/drawing-girl.jpg'
        # Release builds shorten drawable filenames. Resolve the resource table first.
        table=subprocess.check_output([tools/'aapt2','dump','resources',path],text=True)
        image=re.search(r'drawable/assets_drawinggirl\s+\(mdpi\) \(file\) (\S+)',table)
        assert image and z.read(image[1])==sheet.read_bytes()
        assert b'fixturePNG' not in js
        assert b'drawing-girl' in js
        # The SDK also contains bare key-type prefixes. Match only a configured public key.
        public=bool(re.search(rb'sb_publishable_[a-zA-Z0-9_-]{30,}',js))
        if '--demo' in sys.argv:
            assert not public
        else:
            assert b'eifblvimushksrvfhhdi.supabase.co' in js and public
        print('Verified drawing asset, mode', 'demo' if '--demo' in sys.argv else 'play-test')
        # The Supabase SDK contains the literal key-type prefix in its JWT guard.
        assert not re.search(rb'(?:sb_secret_|sk-proj-)[A-Za-z0-9_-]{24,}',js)
        print('ELF64 libraries',len(files),'unresolved DT_NEEDED 0, sha256',hashlib.sha256(path.read_bytes()).hexdigest())
        return cert,names,hashlib.sha256(js).hexdigest()

arm=check(Path(sys.argv[1]),'arm64-v8a',183,'aarch64-linux-android')
x86=check(Path(sys.argv[2]),'x86_64',62,'x86_64-linux-android')
assert arm==x86,'signer, library set or JS bundle differs'
print('Identical signer, native library names and Hermes bundle',arm[2])
