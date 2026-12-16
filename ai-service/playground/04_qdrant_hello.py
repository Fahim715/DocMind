from qdrant_client import QdrantClient, models
from sentence_transformers import SentenceTransformer

client = QdrantClient(url="http://localhost:6333")
model = SentenceTransformer("BAAI/bge-small-en-v1.5")
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "

# 1) Create a collection whose vectors have 384 numbers, compared by cosine similarity.
if client.collection_exists("playground"):
    client.delete_collection("playground")
client.create_collection(
    "playground",
    vectors_config=models.VectorParams(size=384, distance=models.Distance.COSINE),
)

# 2) Insert ("upsert") a few points with payloads.
docs = [
    {"text": "New parents get 16 weeks of paid parental leave.", "workspace_id": 1},
    {"text": "Laptops are replaced every 3 years.",              "workspace_id": 2},
    {"text": "Vendor contracts above $50k need legal review.",   "workspace_id": 3},
]
vectors = model.encode([d["text"] for d in docs], normalize_embeddings=True)
client.upsert("playground", points=[
    models.PointStruct(id=i, vector=v.tolist(), payload=d)
    for i, (v, d) in enumerate(zip(vectors, docs))
])

# 3) Search with a filter: only workspaces 1 and 2 are allowed for this user.
question = "How long is maternity leave?"
qv = model.encode(QUERY_PREFIX + question, normalize_embeddings=True).tolist()
result = client.query_points(
    "playground",
    query=qv,
    query_filter=models.Filter(must=[
        models.FieldCondition(key="workspace_id", match=models.MatchAny(any=[1, 2])),
    ]),
    limit=3,
    with_payload=True,
)
for p in result.points:
    print(round(p.score, 3), p.payload["text"])