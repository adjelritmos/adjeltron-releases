# Arranque: monta a flash, grava os ficheiros do projeto (só com a flash vazia) e dá nomes aos pinos.
import vfs, _adj

bdev = _adj.Flash()
try:
    fs = vfs.VfsLfs2(bdev)
except OSError:
    vfs.VfsLfs2.mkfs(bdev)
    fs = vfs.VfsLfs2(bdev)
vfs.mount(fs, "/")


def put(path, data):
    import os

    parts = path.split("/")
    for i in range(1, len(parts)):
        try:
            os.mkdir("/".join(parts[:i]))
        except OSError:
            pass
    with open(path, "wb") as f:
        f.write(data)


for path, data in _adj.call("files"):
    put(path, data)
_adj.board(dict(_adj.call("board")))
check = _adj.call("check")
if check:
    import sys, gc

    for name in check:
        gc.collect()
        try:
            compile(open(name).read(), name, "exec")
        except SyntaxError as e:
            print("<<adj-erro>>")
            sys.print_exception(e)
        except MemoryError:
            pass
    print("<<adj-fim>>")
    _adj.call("halt")
del vfs, _adj, bdev, fs, put, check
import gc

gc.collect()
del gc
