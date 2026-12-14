
import torch
a = torch.tensor([1.0, 2.0, 3.0])
b = torch.tensor([4.0, 5.0, 6.0])
print("a+b =", a + b)
print("a*b =", a * b)
print("a@b =", a @ b)

m = torch.rand(2,3)
print("m.shape =", m.shape)

if torch.cuda.is_available():
    device = "cuda"
elif torch.backends.mps.is_available():
    device = "mps"
else:
    device = "cpu"
print("device =", device)

x  = torch.tensor([2.0], requires_grad = True)
y = x**2 + 3*x
y.backward()
print("dy/dx at x=2 =", x.grad.item())