from langchain.agents import create_agent
from langchain.tools import tool
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_core.vectorstores import InMemoryVectorStore

from agency.practice import call, pretend_chat_model

WORDS = ["return", "refund", "delivery", "days", "gift", "card"]


class CountWords(Embeddings):
    """A toy. A real embedding model also understands words that only mean something similar."""

    def embed_query(self, text: str) -> list[float]:
        return [text.lower().count(word) + 0.01 for word in WORDS]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self.embed_query(text) for text in texts]


store = InMemoryVectorStore(CountWords())
store.add_documents(
    [
        Document("Return a book within 30 days for a full refund.", metadata={"source": "returns.md"}),
        Document("Delivery takes two to three days.", metadata={"source": "delivery.md"}),
        Document("A gift card is valid for five years.", metadata={"source": "gifts.md"}),
    ]
)


@tool
def search_help(question: str) -> str:
    """Search the help pages of the shop."""
    found = store.similarity_search(question, k=1)
    return "\n".join(f"{doc.page_content} (from {doc.metadata['source']})" for doc in found)


agent = create_agent(
    pretend_chat_model(call("search_help", question="return a book refund"), "Yes, within 30 days."),
    tools=[search_help],
)
state = agent.invoke({"messages": [{"role": "user", "content": "Can I send a book back?"}]})
for message in state["messages"][2:]:
    print(f"{message.type}:", message.text)
