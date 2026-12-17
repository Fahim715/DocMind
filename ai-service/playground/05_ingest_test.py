import sys
from pathlib import Path

from app.chunking import chunk_pages
from app.embeddings import embed_passages, embed_query
from app.parsing import extract_pages
from app import vector_store

path = Path(sys.argv[1] if len(sys.argv) > 1 else "playground/sample.pdf")
pages = extract_pages(path.name, path.read_bytes())
chunks = chunk_pages(pages)
print(f"{len(pages)} pages -> {len(chunks)} chunks")

vector_store.ensure_collection()
vector_store.delete_document(999)
vector_store.upsert_chunks(999, 1, path.name, chunks, embed_passages([c["text"] for c in chunks]))

question = input("Ask something about the document: ")
for hit in vector_store.search(embed_query(question), workspace_ids=[1], limit=3):
    print(f"\n[{hit['score']:.3f}] page {hit['page']}: {hit['text'][:300]}")