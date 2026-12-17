export function PythonCode({ code }: { code: string }) {
  const tokens = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|#[^\n]*|\b(?:from|import|def|return|with|as|for|in|if|not|or|raise|else|True|False|None|null|true|false)\b|\b\d+(?:\.\d+)?\b)/g;
  return code.split(tokens).map((token, index) => {
    if (index % 2 === 0) return token;
    const style = token.startsWith("#") ? "comment" : /^["']/.test(token) ? "string" : /^\d/.test(token) ? "number" : "keyword";
    return <span className={`python-${style}`} key={index}>{token}</span>;
  });
}

