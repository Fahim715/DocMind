from sentence_transformers import SentenceTransformer

model = SentenceTransformer("BAAI/bge-small-en-v1.5")
# BGE models work best when *questions* get this short instruction in front. Passages do not.
query = "Represent this sentence for searching relevant passages: time off for new parents"
passages = [
    "Parental leave: employees who become parents receive 16 weeks of paid leave.",
    "Expense reports must be submitted within 30 days.",
]
q = model.encode(query, normalize_embeddings=True)
p = model.encode(passages, normalize_embeddings=True)
print(model.similarity(q, p))   # higher number = better match