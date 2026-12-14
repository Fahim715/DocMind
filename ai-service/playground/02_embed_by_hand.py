import torch
import torch.nn.functional as F
from transformers import AutoTokenizer, AutoModel

name = "BAAI/bge-small-en-v1.5"          # downloaded once (~130 MB), then cached
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModel.from_pretrained(name).eval()   # eval() = inference mode, no training behaviour

sentences = [
    "How many vacation days do new employees get?",
    "New staff receive 20 days of paid annual leave in their first year.",
    "The coffee machine on floor 3 is cleaned every Friday.",
]

batch = tokenizer(sentences, padding=True, truncation=True, return_tensors="pt")
print("token ids for sentence 0:", batch["input_ids"][0][:12].tolist(), "...")

with torch.inference_mode():             # no gradients needed: faster, less memory
    output = model(**batch)

# output.last_hidden_state has shape [3 sentences, N tokens, 384 numbers]
vectors = output.last_hidden_state[:, 0]  # take token 0 (CLS) of every sentence -> [3, 384]
vectors = F.normalize(vectors, p=2, dim=1)
print("vector shape:", tuple(vectors.shape))

similarity = vectors @ vectors.T          # [3, 3] table of cosine similarities
for i, s in enumerate(sentences):
    print(f"{similarity[0, i]:.3f}  {s}")