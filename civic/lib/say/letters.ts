/** Letters to start from. Plain, short, one ask each, with gaps only the writer can fill. */
export function mlaLetter({ subject, amount, detail }: { subject: string; amount: string; detail: string }): string {
  return `Dear [your MLA's name],

I live in [your town or neighbourhood], in your riding.

I'm writing about ${subject}. The province's published records show ${amount}. ${detail}

I don't support this spending because [your reason, in a sentence or two].

I'd like to see [what you want instead].

Would you raise this with the minister, and tell me in writing what you hear back?

[your name and how to reach you]`;
}

export function departmentLetter({ buyer, question, numbers }: { buyer: string; question: string; numbers: string[] }): string {
  return `To ${buyer}:

I have a question about the province's published list of contracts given without competition.

${question}
${numbers.length ? `\nContract numbers: ${numbers.slice(0, 20).join(", ")}\n` : ""}
There may be a simple answer, and I'd like to hear it. If the published record is wrong, please tell me that too.

Could you reply in writing within two weeks?

[your name and how to reach you]`;
}
