"""Usage: ANDROID_HOME=... python tests/verify-apks.py arm64.apk x86_64.apk [--demo]"""
import hashlib, os, re, struct, subprocess, sys, tempfile, zipfile
from pathlib import Path

sdk=Path(os.environ['ANDROID_HOME'])
tools=sdk/'build-tools'/'36.0.0'
required={'libreactnative.so','libhermes.so','libfbjni.so','libjsi.so',
          'libc++_shared.so','libappmodules.so','libexpo-modules-core.so'}
def hermes_strings(js):
    # Hermes bytecode v96 packs unrelated strings contiguously (sometimes overlapping).
    # Check the declared string lengths, not arbitrary runs of ASCII in the binary.
    if struct.unpack_from('<I',js,8)[0]!=96:
        raise ValueError('Update the Hermes string table reader for this bytecode version')
    functions,kinds,ids,count,overflow,length=struct.unpack_from('<6I',js,40)
    table=128+16*functions+4*(kinds+ids)
    long_table=table+4*count
    start=long_table+8*overflow
    assert start+length<=len(js)
    for i in range(count):
        entry=struct.unpack_from('<I',js,table+4*i)[0]
        wide=entry&1
        offset=(entry>>1)&0x7fffff
        n=entry>>24
        if n==255:
            assert offset<overflow
            offset,n=struct.unpack_from('<II',js,long_table+8*offset)
        size=n*(1+wide)
        assert offset+size<=length
        raw=js[start+offset:start+offset+size]
        yield raw.decode('utf-16-le' if wide else 'latin1',errors='replace')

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
        strings=list(hermes_strings(js))
        assert 'sb_secret_' in strings and 'sb_publishable_' in strings
        public=[s for s in strings if re.fullmatch(r'sb_publishable_[a-zA-Z0-9_-]{30,}',s)]
        if '--demo' in sys.argv:
            assert not public
        else:
            assert b'eifblvimushksrvfhhdi.supabase.co' in js and len(public)==1
        assert not any(re.search(r'(?:sb_secret_|sk-proj-)[A-Za-z0-9_-]{24,}',s) for s in strings)
        print('Verified drawing asset, mode', 'demo' if '--demo' in sys.argv else 'play-test')
        print('ELF64 libraries',len(files),'unresolved DT_NEEDED 0, sha256',hashlib.sha256(path.read_bytes()).hexdigest())
        return cert,names,hashlib.sha256(js).hexdigest()

arm=check(Path(sys.argv[1]),'arm64-v8a',183,'aarch64-linux-android')
x86=check(Path(sys.argv[2]),'x86_64',62,'x86_64-linux-android')
assert arm==x86,'signer, library set or JS bundle differs'
print('Identical signer, native library names and Hermes bundle',arm[2])
