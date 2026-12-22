from pydantic_ai import Agent
from pydantic_ai.models.function import FunctionModel
from pydantic_ai.messages import ModelResponse, TextPart
from pydantic_evals import Case, Dataset
from pydantic_evals.evaluators import EqualsExpected


def guess(messages, info):  # a very simple "model": it looks for one word
    text = messages[-1].parts[-1].content
    return ModelResponse(parts=[TextPart("refund" if "money" in text else "other")])


agent = Agent(FunctionModel(guess), instructions="Answer with one word: refund or other.")


async def classify(text: str) -> str:
    return (await agent.run(text)).output


dataset = Dataset(
    name="support messages",
    cases=[
        Case(name="clear", inputs="I want my money back", expected_output="refund"),
        Case(name="unrelated", inputs="Do you sell maps?", expected_output="other"),
        Case(name="polite", inputs="Could I return this book?", expected_output="refund"),
    ],
    evaluators=[EqualsExpected()],
)

report = dataset.evaluate_sync(classify, progress=False)
for case in report.cases:
    passed = all(a.value for a in case.assertions.values())
    print("pass" if passed else "FAIL", "|", case.name, "|", case.output)
