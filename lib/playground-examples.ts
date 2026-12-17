export const defaultModel = "gemma-4-e2b";
export const defaultPrompt = "Explain what an inference API is in one sentence.";
export const prometheusBaseUrl = "https://prometheus.tail01fcae.ts.net/v1";

export type PlaygroundConfig = { model: string; prompt: string; system: string; stream: boolean };

const conciseInstruction = "Keep responses concise and directly answer the user's request. Avoid unnecessary elaboration or repetition.";

export function playgroundRequest({ model, prompt, system, stream }: PlaygroundConfig) {
  const messages = [
    { role: "system", content: system.trim() ? `${system}\n\n${conciseInstruction}` : conciseInstruction },
    { role: "user", content: prompt },
  ];
  return { model, messages, stream, ...(stream ? { stream_options: { include_usage: true } } : {}) };
}

export function pythonExample(config: PlaygroundConfig) {
  const { model, messages, stream } = playgroundRequest(config);
  return `import os
from openai import OpenAI

client = OpenAI(
    base_url=${JSON.stringify(prometheusBaseUrl)},
    api_key=os.environ["PROMETHEUS_API_KEY"],
)

messages = [
${messages.map(message => `    ${JSON.stringify(message)},`).join("\n")}
]

${stream ? "with" : "response ="} client.chat.completions.create(
    model=${JSON.stringify(model)},
    messages=messages,
    stream=${stream ? "True,\n    stream_options={\"include_usage\": True}," : "False,"}
)${stream ? ` as chunks:
    for chunk in chunks:
        if chunk.choices:
            print(chunk.choices[0].delta.content or "", end="", flush=True)
        if chunk.usage:
            print("\\nUsage:", chunk.usage.model_dump())` : `
print(response.choices[0].message.content or "")`}
`;
}

const langChainModel = `from langchain_openai import ChatOpenAI

model = ChatOpenAI(
    model=os.getenv("PROMETHEUS_MODEL", "${defaultModel}"),
    base_url=${JSON.stringify(prometheusBaseUrl)},
    api_key=os.environ["PROMETHEUS_API_KEY"],
    use_responses_api=False,
)`;

const conversion = `@tool
def celsius_to_fahrenheit(celsius: float) -> str:
    """Convert a Celsius temperature to Fahrenheit."""
    return f"{celsius * 9 / 5 + 32:g} degrees Fahrenheit"
`;

export const advancedExamples = [
  {
    id: "langchain", label: "LangChain integration",
    description: "Point ChatOpenAI at the Prometheus /v1 gateway. invoke sends a standard chat completion request.",
    code: `import os
${langChainModel}

reply = model.invoke("Explain what an inference API is in one sentence.")
print(reply.content)
`,
  },
  {
    id: "tools", label: "Function and tool binding",
    description: "Bind a function schema and inspect the model’s returned call and arguments. Binding a tool does not run it.",
    code: `import os
from langchain_core.tools import tool
${langChainModel}

${conversion}
bound = model.bind_tools(
    [celsius_to_fahrenheit], tool_choice="required", parallel_tool_calls=False
)
reply = bound.invoke("Use the conversion tool for 20 degrees Celsius.")
print(reply.tool_calls)
`,
  },
  {
    id: "agent", label: "LangChain agent",
    description: "The locally run LangChain agent invokes the bound function, sends the tool result back to Prometheus, and prints the final reply. Use a model with tool support.",
    code: `import os
from langchain.agents import create_agent
from langchain_core.tools import tool
${langChainModel}

${conversion}
agent = create_agent(
    model=model,
    tools=[celsius_to_fahrenheit],
    system_prompt="Use the conversion tool for temperature conversions, then answer briefly.",
)

result = agent.invoke({
    "messages": [{"role": "user", "content": "Convert 20 degrees Celsius to Fahrenheit."}],
})
print(result["messages"][-1].content)
`,
  },
];

