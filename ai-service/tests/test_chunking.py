from app.chunking import chunk_pages


def test_chunks_have_pages_and_overlap():
    text = ". ".join(f"Sentence number {i} about leave policy" for i in range(200))
    chunks = chunk_pages([{"page": 7, "text": text}], size=800, overlap=150)
    assert len(chunks) > 5
    assert all(c["page"] == 7 for c in chunks)
    assert all(len(c["text"]) <= 800 for c in chunks)
    # consecutive chunks share some text (the overlap)
    assert chunks[0]["text"][-50:] in chunks[0]["text"] + chunks[1]["text"]
    assert [c["chunk_index"] for c in chunks] == list(range(len(chunks)))


def test_empty_page_gives_no_chunks():
    assert chunk_pages([{"page": 1, "text": "   \n\n  "}]) == []