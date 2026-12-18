from app.rag import answer_once
from app.schemas import ChatRequest

while True:
    q = input("\nQuestion (empty to quit): ").strip()
    if not q:
        break
    result = answer_once(ChatRequest(question=q, workspace_ids=[1], style="concise"))
    print("\n" + result["answer"])
    for s in result["sources"]:
        print(f"  [{s['n']}] {s['title']} p.{s['page']} (score {s['score']})")
    print("  usage:", result["usage"])