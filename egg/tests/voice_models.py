"""Tiny interface fixtures for real CPU ONNX Runtime, without installing an exporter."""
import numpy as np


def varint(n):
    return bytes([n]) if n<128 else bytes([128+n%128])+varint(n//128)


def field(k,value):
    if isinstance(value,int):
        return varint(k*8)+varint(value)
    if isinstance(value,str):
        value=value.encode()
    return varint(k*8+2)+varint(len(value))+value


def info(name,kind,shape):
    dims=b"".join(field(1,field(1,d) if isinstance(d,int) else field(2,d)) for d in shape)
    return field(1,name)+field(2,field(1,field(1,kind)+field(2,dims)))


def constant(name,value):
    a=np.array(value,dtype="<f4")
    return b"".join(field(1,d) for d in a.shape)+field(2,1)+field(8,name)+field(9,a.tobytes())


def model(path,sq=False,aligned=True):
    # A short speech-band test oscillator is deliberately independent of the words.
    pcm=np.sin(np.arange(7200)*np.pi/60)*.14
    ids="input" if sq else "input_ids"
    wav="output" if sq else "waveform"
    params=[("input_lengths",7,[1]),("scales",1,[3])] if sq else [("style",1,[1,256]),("speed",1,[1])]
    inputs=[(ids,7,[1,"n"]),*params]
    outputs=[(wav,1,[1,7200])]
    graph=field(2,"voice-test")+field(5,constant(wav,[pcm]))
    if aligned:
        outputs.append(("durations",1,[1,"n"]))
        graph+=field(5,constant("one",[1.]))
        for op,arguments,result in (("Shape",[ids],"shape"),("ConstantOfShape",["shape"],"zeros"),("Add",["zeros","one"],"durations")):
            graph+=field(1,b"".join(field(1,a) for a in arguments)+field(2,result)+field(4,op))
    graph+=b"".join(field(11,info(*v)) for v in inputs)+b"".join(field(12,info(*v)) for v in outputs)
    path.write_bytes(field(1,8)+field(7,graph)+field(8,field(2,14)))


def projections(path,piper=False):
    graph=field(2,"projection-test")
    if piper:
        inputs=[("input",7,[1,"n"]),("input_lengths",7,[1]),("scales",1,[3])]
        values={"pred":[[[.45,1.5,2.5]]]}
        nodes=[("Ceil","ceil",["pred"],"output")]
        outputs=[("output",1,[1,1,3])]
    else:
        inputs=[("input_ids",7,[1,"n"]),("style",1,[1,256]),("speed",1,[1])]
        values={"f":[[100.,200.]],"n":[[1.,2.]],"matrix":np.eye(2),"pred":[[1.,2.,3.]]}
        nodes=[("MatMul","/F0_proj/MatMul",["f","matrix"],"pitch"),
               ("MatMul","/N_proj/MatMul",["n","matrix"],"energy"),
               ("Add","sum",["pitch","energy"],"waveform"),
               ("Div","dur",["pred","speed"],"durations")]
        outputs=[("waveform",1,[1,2]),("durations",1,[1,3])]
    for name,value in values.items():
        graph+=field(5,constant(name,value))
    for op,name,args,out in nodes:
        graph+=field(1,b"".join(field(1,a) for a in args)+field(2,out)+field(3,name)+field(4,op))
    graph+=b"".join(field(11,info(*v)) for v in inputs)+b"".join(field(12,info(*v)) for v in outputs)
    path.write_bytes(field(1,8)+field(7,graph)+field(8,field(2,14)))

