"""Offline graph preparation. Only edit identifiable projections, never guess a tensor index."""
from pathlib import Path
import sys


def schema():
    # A partial ONNX protobuf descriptor keeps untouched weights, attributes and metadata
    # as unknown fields. This also works on a host with protobuf but no ONNX exporter.
    from google.protobuf import descriptor_pb2, descriptor_pool, message_factory
    spec=descriptor_pb2.FileDescriptorProto(name="speech.proto",syntax="proto2")
    def message(name,*fields):
        msg=spec.message_type.add(name=name)
        for number,key,kind in fields:
            repeated=key.endswith("*")
            f=msg.field.add(number=number,name=key.rstrip("*"),label=3 if repeated else 1)
            if isinstance(kind,int):
                f.type=kind
            else:
                f.type=11
                f.type_name="."+kind
    message("Dim",(1,"value",3),(2,"symbol",9))
    message("Shape",(1,"dim*","Dim"))
    message("Tensor",(1,"element",5),(2,"shape","Shape"))
    message("Type",(1,"tensor","Tensor"))
    message("Info",(1,"name",9),(2,"type","Type"))
    message("Node",(1,"input*",9),(2,"output*",9),(3,"name",9),(4,"op",9))
    message("Weight",(8,"name",9))
    message("Graph",(1,"node*","Node"),(5,"weight*","Weight"),(11,"input*","Info"),(12,"output*","Info"))
    message("Model",(7,"graph","Graph"))
    pool=descriptor_pool.DescriptorPool()
    pool.Add(spec)
    return message_factory.GetMessageClass(pool.FindMessageTypeByName("Model"))


def port(ports,name,shape):
    tensor=ports.add(name=name).type.tensor
    tensor.element=1
    for dim in shape:
        if isinstance(dim,int):
            tensor.shape.dim.add(value=dim)
        else:
            tensor.shape.dim.add(symbol=dim)


def unique(nodes,why):
    if len(nodes)!=1:
        raise ValueError(f"Expected one {why}, found {len(nodes)}. Original export unchanged.")
    return nodes[0]


def instrument(model):
    graph=model.graph
    inputs={v.name for v in graph.input}
    outputs={v.name for v in graph.output}
    if {"input","input_lengths","scales"}<=inputs:
        if "durations" in outputs:
            raise ValueError("Piper already exports durations")
        # VITS rounds its predicted lengths upward before expanding the alignment.
        node=unique([n for n in graph.node if n.op=="Ceil"],"Piper duration Ceil")
        graph.node.add(op="Identity",name="speech_durations",input=[node.output[0]],output=["durations"])
        port(graph.output,"durations",[1,1,"tokens"])
        return
    if inputs!={"input_ids","style","speed"} or not {"waveform","durations"}<=outputs:
        raise ValueError("Expected a timestamped Kokoro export")
    def projection(name):
        return unique([n for n in graph.node if "/"+name+"/" in n.name.lower() and n.op in ("Conv","Gemm","MatMul")],name)
    pitch,energy=projection("f0_proj"),projection("n_proj")
    duration=unique([n for n in graph.node if n.op=="Div" and "speed" in n.input],"duration speed divisor")
    for name in ("pitch_ratio","pitch_span","energy_scale"):
        port(graph.input,name,[1])
    port(graph.input,"duration_scale",["tokens"])
    nodes=list(graph.node)
    del graph.node[:]
    def add(op,out,*args):
        graph.node.add(op=op,name="speech_"+out,input=args,output=[out])
    for original in nodes:
        node=graph.node.add()
        node.CopyFrom(original)
        if original not in (duration,pitch,energy):
            continue
        out=node.output[0]
        raw="speech_raw_"+out
        node.output[0]=raw
        if original==pitch:
            # Expand or compress deviations from the clause mean. Preserve unvoiced frames.
            add("ReduceMean","speech_mean",raw)
            add("Sub","speech_delta",raw,"speech_mean")
            add("Mul","speech_scaled","speech_delta","pitch_span")
            add("Add","speech_contour","speech_mean","speech_scaled")
            add("Mul","speech_shifted","speech_contour","pitch_ratio")
            add("Sub","speech_zero","speech_mean","speech_mean")
            add("Greater","speech_voiced",raw,"speech_zero")
            add("Where",out,"speech_voiced","speech_shifted",raw)
        else:
            add("Mul",out,raw,"duration_scale" if original==duration else "energy_scale")


FEATURES={"/encoder/MatMul_1_output_0":[1,512,"frames"],
          "/encoder/Reshape_output_0":[1,"steps"],"/encoder/Reshape_1_output_0":[1,"steps"]}


def split(model,decoder=False):
    """Keep a dependency closure. The encoder plans one intact phrase before audio starts."""
    g=model.graph
    result={n.output[0] for n in g.node if n.output}
    if not FEATURES.keys()<=result or "/encoder/Clip_output_0" not in result:
        raise ValueError("Unsupported Kokoro encoder boundary")
    if decoder:
        del g.output[1:]
        if g.output[0].name!="waveform":
            raise ValueError("Unexpected waveform output")
        for name,dims in FEATURES.items():
            port(g.input,name,dims)
    else:
        del g.output[:]
        for name,dims in FEATURES.items():
            port(g.output,name,dims)
        # The published durations are floating predictions. Only these rounded,
        # minimum-one lengths actually drive the waveform expansion.
        port(g.output,"/encoder/Clip_output_0",[1,"tokens"])
    boundary={v.name for v in g.input}
    needed={v.name for v in g.output}
    for i in reversed(range(len(g.node))):
        node=g.node[i]
        if any(o in needed and o not in boundary for o in node.output):
            needed.update(node.input)
        else:
            del g.node[i]
    for items in (g.input,g.weight):
        for i in reversed(range(len(items))):
            if items[i].name not in needed:
                del items[i]


def prepare(src,dst,stage=None,max_bytes=None):
    model=schema().FromString(src.read_bytes())
    instrument(model)
    if stage:
        split(model,stage=="decoder")
    data=model.SerializeToString()
    del model
    if max_bytes is not None and len(data)>max_bytes:
        raise ValueError("Prepared graph exceeds its size limit")
    # Parse and type-check in the actual runtime before installing beside the original.
    import onnxruntime as ort
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=2
    opt.inter_op_num_threads=1
    opt.graph_optimization_level=ort.GraphOptimizationLevel.ORT_DISABLE_ALL
    check=ort.InferenceSession(data,opt,providers=["CPUExecutionProvider"])
    print(dst.name,[i.name for i in check.get_inputs()],[v.name for v in check.get_outputs()])
    with dst.open("xb") as f:
        f.write(data)


if __name__=="__main__":
    from .engine import DEFAULT, locate
    root=Path(sys.argv[1]) if len(sys.argv)>1 else DEFAULT
    failed=False
    for folder,names,target,stage in (("kokoro",("model.onnx",),"encoder.onnx","encoder"),
                                      ("kokoro",("model.onnx",),"decoder.onnx","decoder"),
                                      ("kokoro",("model_quantized.onnx",),"model_control.onnx",None),
                                      ("albanian",("sq_AL-edon-medium.onnx",),"sq_AL-edon-medium_control.onnx",None)):
        path=locate(root/folder,*names)
        if path and not path.with_name(target).exists():
            try:
                prepare(path,path.with_name(target),stage)
            except Exception as exc:
                print(f"{folder} left unmodified. {exc}")
                failed=True
    sys.exit(int(failed))
