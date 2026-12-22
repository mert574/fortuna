"""Builds the gRPC classes from the shared proto file the first time they are needed."""
import importlib
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PROTO_DIRS = [
    os.path.join(HERE, "proto"),
    os.path.abspath(os.path.join(HERE, "..", "..", "..", "packages", "server", "proto")),
]


def _proto_dir():
    for directory in PROTO_DIRS:
        if os.path.exists(os.path.join(directory, "fortuna.proto")):
            return directory
    raise FileNotFoundError("fortuna.proto was not found")


def load():
    from grpc_tools import protoc

    output = os.path.join(tempfile.gettempdir(), "fortuna_python_stubs")
    os.makedirs(output, exist_ok=True)
    proto_dir = _proto_dir()
    code = protoc.main(
        [
            "protoc",
            "-I" + proto_dir,
            "--python_out=" + output,
            "--grpc_python_out=" + output,
            os.path.join(proto_dir, "fortuna.proto"),
        ]
    )
    if code != 0:
        raise RuntimeError("protoc failed")
    if output not in sys.path:
        sys.path.insert(0, output)
    return importlib.import_module("fortuna_pb2"), importlib.import_module("fortuna_pb2_grpc")
