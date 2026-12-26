"""Trained weights -> web/public/model/movement.onnx, checked against PyTorch before it is trusted."""
import sys
import numpy as np, onnxruntime as ort, torch
from data import C, ROOT
from movement import H, Movement

kind = sys.argv[1]
m = Movement(kind == "graph")
m.load_state_dict(torch.load(ROOT / f"data/work/{kind}.pt", map_location="cpu"))
m.eval()
out = ROOT / "web/public/model/movement.onnx"
out.parent.mkdir(parents=True, exist_ok=True)
x, t = torch.rand(3, H, 11, 2) * 45, torch.tensor([0, 7, 30])
torch.onnx.export(m, (x, t), out, input_names=["history", "team"], output_names=["step"], dynamo=False, opset_version=17,
                  dynamic_axes={"history": {0: "b"}, "team": {0: "b"}, "step": {0: "b"}})
s = ort.InferenceSession(str(out))
for b in (1, 100):
    x, t = torch.rand(b, H, 11, 2) * 45, torch.randint(0, 31, (b,))
    gap = np.abs(s.run(None, {"history": x.numpy(), "team": t.numpy()})[0] - m(x, t).detach().numpy()).max()
    assert gap < 1e-3, gap
print(f"exported {kind}: {out.stat().st_size / 1e3:.0f} KB, matches PyTorch to 0.001 ft")
