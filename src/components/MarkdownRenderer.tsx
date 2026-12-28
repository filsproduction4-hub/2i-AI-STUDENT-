import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

interface MarkdownRendererProps {
  content: string;
}

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="mt-5 mb-2.5 text-lg font-bold tracking-tight text-white first:mt-0 sm:text-xl">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 mb-2 text-base font-semibold tracking-tight text-[#FFD700] first:mt-0 sm:text-[17px]">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-1.5 text-[15px] font-semibold text-white first:mt-0">
      {children}
    </h3>
  ),
  p: ({ children }) => (
    <p className="mb-3 leading-[1.68] text-[#EDF2FA] last:mb-0">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="mb-3 list-disc space-y-1.5 pl-5 leading-[1.65] text-[#EDF2FA] marker:text-[#FFD700]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-3 list-decimal space-y-1.5 pl-5 leading-[1.65] text-[#EDF2FA] marker:font-semibold marker:text-[#FFD700]">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold text-white">{children}</strong>
  ),
  em: ({ children }) => <em className="italic text-[#C3D1E6]">{children}</em>,
  hr: () => <hr className="my-5 border-white/[0.1]" />,
  blockquote: ({ children }) => (
    <blockquote className="my-3.5 rounded-xl border border-[#FFD700]/20 bg-[#0B2348]/80 px-4 py-3 text-[#E2EAF6]">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#FFD700] underline decoration-[#FFD700]/50 underline-offset-2 transition-colors hover:text-[#FFE44D]"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="scrollbar-navy my-4 w-full overflow-x-auto rounded-xl border border-white/[0.12] bg-[#0B2348]/60">
      <table className="w-full min-w-[360px] border-collapse text-left text-[13px] sm:text-sm">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="border-b border-[#FFD700]/25 bg-[#0B2348] text-[#FFD700]">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-white/[0.07]">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="transition-colors hover:bg-white/[0.03]">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="whitespace-nowrap px-3.5 py-2.5 font-semibold">{children}</th>
  ),
  td: ({ children }) => (
    <td className="px-3.5 py-2.5 text-[#EDF2FA] tabular-nums">{children}</td>
  ),
  pre: ({ children }) => (
    <pre className="scrollbar-navy my-3.5 overflow-x-auto rounded-xl border border-white/[0.1] bg-[#081C3F] p-3.5 font-mono text-[13px] leading-relaxed text-[#E2EAF6]">
      {children}
    </pre>
  ),
  code: ({ className, children }) => {
    const isBlock = Boolean(className?.includes('language-'));
    if (isBlock) {
      return <code className={className}>{children}</code>;
    }
    return (
      <code className="rounded-md bg-[#0B2348] px-1.5 py-0.5 font-mono text-[0.9em] text-[#FFD700]">
        {children}
      </code>
    );
  },
};

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="prose-2i min-w-0 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: 'ignore' }]]}
        components={markdownComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
